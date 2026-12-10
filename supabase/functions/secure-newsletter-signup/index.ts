// access: public — reader-facing or public data only; never returns a private feed's content.
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface NewsletterSignupRequest {
  email: string;
  name?: string;
  topicId: string;
  notificationType?: 'daily' | 'weekly' | 'both';
  source?: string;
}

// SHA-256 hash function using Web Crypto API
const sha256Hash = async (str: string): Promise<string> => {
  const encoder = new TextEncoder();
  const data = encoder.encode(str.toLowerCase().trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

// Simple hash for IP (doesn't need crypto strength)
const simpleHash = (str: string): string => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { email, name, topicId, notificationType = 'daily', source }: NewsletterSignupRequest = await req.json();

    // Normalise signup source (only a known allowlist is stored)
    const allowedSources = ['feed', 'widget', 'api'];
    const signupSource = allowedSources.includes((source || '').toLowerCase())
      ? (source as string).toLowerCase()
      : 'feed';

    // Derive the embedding domain server-side from the request origin/referer
    let sourceDomain: string | null = null;
    try {
      const originHeader = req.headers.get('origin') || req.headers.get('referer');
      if (originHeader) sourceDomain = new URL(originHeader).hostname;
    } catch (_) {
      sourceDomain = null;
    }

    // Extract client IP server-side from trusted headers (never trust the body)
    const clientIP =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      null;

    // Validate input
    if (!email || !topicId) {
      return new Response(
        JSON.stringify({ error: 'Email and topicId are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate email format
    const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
    if (!emailRegex.test(email)) {
      return new Response(
        JSON.stringify({ error: 'Invalid email format' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if topic exists and is public
    const { data: topic, error: topicError } = await supabase
      .from('topics')
      .select('id, name, slug, is_public, branding_config')
      .eq('id', topicId)
      .single();

    if (topicError || !topic) {
      return new Response(
        JSON.stringify({ error: 'Topic not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!topic.is_public) {
      return new Response(
        JSON.stringify({ error: 'Topic is not available for public signups' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Hash email and IP for rate limiting (hashing done here, not in DB)
    const emailHash = await sha256Hash(email);
    const ipHash = clientIP ? simpleHash(clientIP) : null;
    
    const { data: rateLimitCheck, error: rateLimitError } = await supabase
      .rpc('check_newsletter_signup_rate_limit', {
        p_email_hash: emailHash,
        p_ip_hash: ipHash
      });

    if (rateLimitError) {
      console.error('Rate limit check error:', rateLimitError);
      return new Response(
        JSON.stringify({ error: 'Rate limit check failed' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!rateLimitCheck) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded. Please try again later.',
          rateLimited: true 
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Record the signup attempt
    await supabase.rpc('record_newsletter_signup_attempt', {
      p_email_hash: emailHash,
      p_ip_hash: ipHash
    });

    if (notificationType === 'both') {
      return await handleBoth(supabase, supabaseUrl, supabaseServiceKey, {
        email: email.trim().toLowerCase(), name, topic, ipHash, signupSource, sourceDomain,
      });
    }
    if (notificationType !== 'daily' && notificationType !== 'weekly') {
      return new Response(JSON.stringify({ error: 'Invalid notification type' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Check if already subscribed to this notification type
    const { data: existingSignup } = await supabase
      .from('topic_newsletter_signups')
      .select('id, email_verified, verification_token')
      .eq('topic_id', topicId)
      .eq('email', email.trim().toLowerCase())
      .eq('notification_type', notificationType)
      .single();

    if (existingSignup) {
      if (existingSignup.email_verified) {
        return new Response(
          JSON.stringify({ 
            message: 'Already subscribed to this briefing',
            alreadySubscribed: true 
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      } else {
        // Resend the same confirmation link: a repeat request never replaces a pending token,
        // so nobody can cancel someone else's link by submitting their address.
        let verificationToken = existingSignup.verification_token as string | null;
        if (!verificationToken) {
          verificationToken = crypto.randomUUID();
          await supabase
            .from('topic_newsletter_signups')
            .update({ verification_token: verificationToken })
            .eq('id', existingSignup.id)
            .is('verification_token', null);
        }

        // Send confirmation email
        await sendConfirmationEmail(supabaseUrl, supabaseServiceKey, {
          signupId: existingSignup.id,
          email: email.trim().toLowerCase(),
          topicName: topic.name,
          topicSlug: topic.slug,
          topicLogoUrl: topic.branding_config?.logo_url,
          verificationToken,
          notificationType
        });

        return new Response(
          JSON.stringify({ 
            success: true,
            message: 'Confirmation email resent. Please check your inbox.',
            pendingVerification: true 
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Generate verification token
    const verificationToken = crypto.randomUUID();

    // Insert the newsletter signup (NOT verified yet)
    const { data: signup, error: insertError } = await supabase
      .from('topic_newsletter_signups')
      .insert({
        topic_id: topicId,
        email: email.trim().toLowerCase(),
        first_name: name?.trim() || null,
        notification_type: notificationType,
        email_verified: false,
        is_active: false, // Will be activated upon verification
        verification_token: verificationToken,
        verification_sent_at: new Date().toISOString(),
        consent_given_at: new Date().toISOString(),
        consent_ip_hash: ipHash,
        signup_source: signupSource,
        source_domain: sourceDomain
      })
      .select()
      .single();

    if (insertError) {
      console.error('Insert error:', insertError);
      
      if (insertError.code === '23505') {
        return new Response(
          JSON.stringify({ 
            message: 'Already subscribed to this briefing',
            alreadySubscribed: true 
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      return new Response(
        JSON.stringify({ error: 'Failed to subscribe' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Send confirmation email
    await sendConfirmationEmail(supabaseUrl, supabaseServiceKey, {
      signupId: signup.id,
      email: email.trim().toLowerCase(),
      topicName: topic.name,
      topicSlug: topic.slug,
      topicLogoUrl: topic.branding_config?.logo_url,
      verificationToken,
      notificationType
    });

    // Log successful signup request
    await supabase
      .from('system_logs')
      .insert({
        level: 'info',
        message: 'Newsletter signup initiated - confirmation email sent',
        context: {
          topic_id: topicId,
          topic_name: topic.name,
          notification_type: notificationType,
          email_domain: email.split('@')[1],
          has_name: !!name
        },
        function_name: 'secure-newsletter-signup'
      });

    return new Response(
      JSON.stringify({ 
        success: true,
        message: `Please check your email to confirm your ${topic.name} subscription!`,
        pendingVerification: true,
        signup_id: signup.id
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Newsletter signup error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

// Helper to send confirmation email
async function sendConfirmationEmail(
  supabaseUrl: string, 
  serviceKey: string, 
  data: {
    signupId: string;
    email: string;
    topicName: string;
    topicSlug: string;
    topicLogoUrl?: string;
    verificationToken: string;
    notificationType: 'daily' | 'weekly' | 'both';
  }
) {
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/send-confirmation-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${serviceKey}`
      },
      body: JSON.stringify(data)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to send confirmation email:', errorText);
    }
  } catch (error) {
    console.error('Error calling send-confirmation-email:', error);
  }
}

// "Both": one shared confirmation code across the pending daily/weekly rows, one email.
// Each row keeps its own unsubscribe_token, so each briefing unsubscribes on its own.
async function handleBoth(
  supabase: any, supabaseUrl: string, serviceKey: string,
  ctx: { email: string; name?: string; topic: any; ipHash: string | null; signupSource: string; sourceDomain: string | null },
) {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const { email, name, topic } = ctx;
  const { data: existing, error: readErr } = await supabase
    .from('topic_newsletter_signups')
    .select('id, notification_type, email_verified, verification_token')
    .eq('topic_id', topic.id).eq('email', email)
    .in('notification_type', ['daily', 'weekly']);
  if (readErr) { console.error('Both read error:', readErr); return json({ error: 'Failed to subscribe' }, 500); }

  const byType = new Map<string, any>((existing || []).map((r: any) => [r.notification_type, r]));
  const pendingTypes = (['daily', 'weekly'] as const).filter((t) => !byType.get(t)?.email_verified);
  if (pendingTypes.length === 0) return json({ message: 'Already subscribed to this briefing', alreadySubscribed: true });

  // Reuse a pending row's existing link so a repeat request never invalidates it.
  const token: string = pendingTypes.map((t) => byType.get(t)?.verification_token).find(Boolean) ?? crypto.randomUUID();
  const now = new Date().toISOString();
  let firstId: string | null = null;
  for (const type of pendingTypes) {
    const row = byType.get(type);
    if (row) {
      const { error } = await supabase.from('topic_newsletter_signups')
        .update({ verification_token: token }).eq('id', row.id).or(`verification_token.is.null,verification_token.eq.${token}`);
      if (error) { console.error('Both update error:', error); return json({ error: 'Failed to subscribe' }, 500); }
      firstId ??= row.id;
    } else {
      const { data, error } = await supabase.from('topic_newsletter_signups').insert({
        topic_id: topic.id, email, first_name: name?.trim() || null, notification_type: type,
        email_verified: false, is_active: false, verification_token: token, verification_sent_at: now,
        consent_given_at: now, consent_ip_hash: ctx.ipHash, signup_source: ctx.signupSource, source_domain: ctx.sourceDomain,
      }).select('id').single();
      if (error && error.code !== '23505') { console.error('Both insert error:', error); return json({ error: 'Failed to subscribe' }, 500); }
      firstId ??= data?.id ?? null;
    }
  }

  const emailType = pendingTypes.length === 2 ? 'both' : pendingTypes[0];
  await sendConfirmationEmail(supabaseUrl, serviceKey, {
    signupId: firstId!, email, topicName: topic.name, topicSlug: topic.slug,
    topicLogoUrl: topic.branding_config?.logo_url, verificationToken: token, notificationType: emailType,
  });
  await supabase.from('system_logs').insert({
    level: 'info', message: 'Newsletter signup initiated (both) - one confirmation email sent',
    context: { topic_id: topic.id, pending_types: pendingTypes, email_domain: email.split('@')[1] },
    function_name: 'secure-newsletter-signup',
  });
  return json({
    success: true, pendingVerification: true, pendingTypes,
    message: `Please check your email to confirm your ${topic.name} subscription!`,
  });
}
