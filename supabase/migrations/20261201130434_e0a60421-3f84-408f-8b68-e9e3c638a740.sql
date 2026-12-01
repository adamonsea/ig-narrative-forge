DO $$
DECLARE cmd text; tok text;
BEGIN
  SELECT command INTO cmd FROM cron.job WHERE jobname = 'topic-automation-hourly';
  tok := substring(cmd from 'Bearer ([^"'']+)');
  PERFORM net.http_post(
    url := 'https://fpoywkjgdapgjtdeooak.supabase.co/functions/v1/universal-topic-scraper',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || tok),
    body := '{"topicId":"d224e606-1a4c-4713-8135-1d30e2d6d0c6","sourceIds":["16a372ff-8e02-41a4-abaa-fd24083c2e69","7bc110f6-342c-4eb2-967e-6e63d79cb283","96d10055-f965-400a-b044-0755a663e092","a3a7619f-f400-4343-8b51-1321f2c0751b"],"forceRescrape":true,"batchSize":4}'::jsonb,
    timeout_milliseconds := 180000
  );
END $$;