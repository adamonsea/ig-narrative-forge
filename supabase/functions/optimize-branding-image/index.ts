import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireTopicManager, requireSystemOrAdmin } from '../_shared/auth.ts';
import { LOGO_SIZES, ICON_SIZES, imageMime, extension, assertSafeSvg, transformUrl } from './processing.ts';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  try {
    const { topicId, imageType, base64Data, backfill = false } = await req.json();
    if (!topicId || !['logo', 'icon'].includes(imageType)) return reply({ success: false, error: 'Choose a feed and image type.' }, 400);
    const deny = backfill ? await requireSystemOrAdmin(req, service, corsHeaders) : await requireTopicManager(req, service, topicId, corsHeaders);
    if (deny) return deny;
    const { data: topic, error } = await service.from('topics').select('branding_config').eq('id', topicId).single();
    if (error) throw error;
    const config = topic.branding_config || {};
    const bucket = imageType === 'logo' ? 'topic-logos' : 'topic-icons';
    let bytes: Uint8Array;
    if (backfill) {
      const source = config[`${imageType}_variants`]?.original || config[`${imageType}_url`];
      if (!source) return reply({ success: true, skipped: 'No image' });
      const url = new URL(source);
      if (url.origin !== new URL(Deno.env.get('SUPABASE_URL')!).origin || !url.pathname.startsWith(`/storage/v1/object/public/${bucket}/${topicId}/`)) throw new Error('Image is outside this feed storage.');
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Original image unavailable.');
      bytes = new Uint8Array(await response.arrayBuffer());
    } else {
      if (typeof base64Data !== 'string' || base64Data.length > 12 * 1024 * 1024) throw new Error('Use an image under 8MB.');
      bytes = Uint8Array.from(atob(base64Data.split('base64,').pop()!), c => c.charCodeAt(0));
    }
    if (bytes.length > 8 * 1024 * 1024) throw new Error('Use an image under 8MB.');
    const mime = imageMime(bytes);
    if (mime === 'image/svg+xml') assertSafeSvg(bytes);
    const version = crypto.randomUUID();
    const path = `${topicId}/${imageType}-${version}`;
    const store = async (suffix: string, data: Uint8Array, type: string) => {
      const file = `${path}-${suffix}.${extension(type)}`;
      const { error } = await service.storage.from(bucket).upload(file, data, { contentType: type, cacheControl: '31536000' });
      if (error) throw error;
      return service.storage.from(bucket).getPublicUrl(file).data.publicUrl;
    };
    const original = await store('original', bytes, mime);
    const variants: Record<string, string> = { original };
    const sizes = imageType === 'logo' ? LOGO_SIZES : ICON_SIZES;
    let primary = original, primarySize = bytes.length;
    for (const [name, [width, height]] of Object.entries(sizes)) {
      // Vectors are already resolution independent. Do not rasterise them.
      if (mime === 'image/svg+xml') { variants[name] = original; continue; }
      const resizedUrl = new URL(transformUrl(original, width, height));
      // Keep PNG icons compatible with Apple touch icons and install surfaces.
      if (imageType === 'icon') resizedUrl.searchParams.set('format', 'origin');
      const response = await fetch(resizedUrl, { headers: { Accept: imageType === 'icon' ? 'image/png' : 'image/webp' }, signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Image resizing unavailable. Your previous image is unchanged.');
      const resized = new Uint8Array(await response.arrayBuffer());
      const resizedMime = imageMime(resized);
      variants[name] = await store(name, resized, resizedMime);
      if (name === 'header' || name === 'pwa-512') {
        // Never make the primary download larger solely for compression.
        if (resized.length < bytes.length) { primary = variants[name]; primarySize = resized.length; }
      }
    }
    // Re-read to preserve settings changed during processing; do not replace a concurrent upload.
    const { data: latest, error: latestError } = await service.from('topics').select('branding_config').eq('id', topicId).single();
    if (latestError) throw latestError;
    if (latest.branding_config?.[`${imageType}_url`] !== config[`${imageType}_url`]) throw new Error('Image changed during processing. Please try again.');
    const { error: saveError } = await service.from('topics').update({ branding_config: { ...latest.branding_config, [`${imageType}_url`]: primary, [`${imageType}_variants`]: variants } }).eq('id', topicId);
    if (saveError) throw saveError;
    return reply({ success: true, originalUrl: primary, variants, originalSize: bytes.length, optimizedSize: primarySize });
  } catch (error) {
    console.error('Branding optimisation failed', error);
    return reply({ success: false, error: error instanceof Error ? error.message : 'Image could not be uploaded.' }, 400);
  }
});
