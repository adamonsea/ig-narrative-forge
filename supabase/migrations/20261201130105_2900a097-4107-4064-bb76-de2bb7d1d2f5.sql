UPDATE public.topic_articles
SET processing_status = 'discarded',
    import_metadata = coalesce(import_metadata, '{}'::jsonb) || jsonb_build_object('dismissed_reason', 'crossed_source_off_patch', 'dismissed_at', now())
WHERE processing_status = 'new'
  AND id IN (
    '97bebf68-8c69-4eb6-a875-f9128fd5e191','d6f29dc2-bde2-4d2e-b31f-d5bb1ae7d855',
    '139ca085-faaa-4507-b59f-2d56c63588af','2e65d32a-d2c8-4a1f-8075-35ef0f0cf96c',
    '2e8655a5-cc99-4b07-974a-4cbe0d4dc4a4','f5b085b1-50bb-4a21-9d41-61a35c7fbf74'
  );