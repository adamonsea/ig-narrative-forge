ALTER TABLE public.content_sources
  ADD COLUMN IF NOT EXISTS added_by uuid DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS added_via text DEFAULT coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', 'system');
COMMENT ON COLUMN public.content_sources.added_by IS 'Account that added the source (null = system job).';
COMMENT ON COLUMN public.content_sources.added_via IS 'Role of the caller that added the source: authenticated, service_role or system.';