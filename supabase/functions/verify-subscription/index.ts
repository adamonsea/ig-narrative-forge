// access: public — reader-facing or public data only; never returns a private feed's content.
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { maskEmail } from '../_shared/maskEmail.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { token } = await req.json();

    if (!token) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Verification token is required'
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`🔐 Verifying subscription token: ${token.substring(0, 8)}...`);

    // Find every signup sharing this token ("Both" = daily + weekly rows; single = one row)
    const { data: rows, error: findError } = await supabase
      .from('topic_newsletter_signups')
      .select('id, email, topic_id, email_verified, notification_type, topics!inner(name, slug)')
      .eq('verification_token', token);
    const signup = rows?.[0];

    if (findError || !signup) {
      console.error('Token not found:', findError);
      return new Response(JSON.stringify({
        success: false,
        error: 'Invalid or expired verification token'
      }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const pendingIds = rows!.filter((r: any) => !r.email_verified).map((r: any) => r.id);

    // Check if already verified
    if (pendingIds.length === 0) {
      return new Response(JSON.stringify({
        success: true,
        alreadyVerified: true,
        message: 'Email already verified',
        topicName: (signup as any).topics?.name,
        topicSlug: (signup as any).topics?.slug
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify the subscription(s)
    const { error: updateError } = await supabase
      .from('topic_newsletter_signups')
      .update({
        email_verified: true,
        verified_at: new Date().toISOString(),
        is_active: true
      })
      .in('id', pendingIds);

    if (updateError) {
      console.error('Failed to verify:', updateError);
      throw new Error('Failed to verify subscription');
    }

    console.log(`✅ Subscription verified for ${maskEmail(signup.email)}`);

    // Log the verification
    await supabase
      .from('system_logs')
      .insert({
        level: 'info',
        message: 'Newsletter subscription verified',
        context: {
          signup_id: signup.id,
          topic_id: signup.topic_id,
          topic_name: (signup as any).topics?.name,
          notification_type: signup.notification_type,
          verified_rows: pendingIds.length
        },
        function_name: 'verify-subscription'
      });

    return new Response(JSON.stringify({
      success: true,
      message: 'Subscription verified successfully',
      topicName: (signup as any).topics?.name,
      topicSlug: (signup as any).topics?.slug,
      email: signup.email
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('💥 Verification error:', error);
    
    return new Response(JSON.stringify({
      success: false,
      error: 'An internal error occurred'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
