REVOKE ALL ON public.agency_enquiries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agency_enquiries TO authenticated;
GRANT ALL ON public.agency_enquiries TO service_role;