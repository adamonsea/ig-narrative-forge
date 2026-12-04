SELECT cron.schedule(
  'agency-billing-sweep',
  '17 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpoywkjgdapgjtdeooak.supabase.co/functions/v1/check-subscription',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')),
    body := '{"action":"agency_sweep"}'::jsonb, timeout_milliseconds := 60000
  ) AS request_id;
  $$
);