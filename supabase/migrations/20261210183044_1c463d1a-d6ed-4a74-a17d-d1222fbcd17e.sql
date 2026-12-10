CREATE TABLE public.agency_enquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 name text NOT NULL,
 email text NOT NULL,
 agency text NOT NULL,
 customers text NOT NULL,
 contact_preference text NOT NULL CHECK (contact_preference IN ('callback','meeting')),
 phone text,
 notification_email_id text
);
GRANT SELECT ON public.agency_enquiries TO authenticated;
GRANT ALL ON public.agency_enquiries TO service_role;
ALTER TABLE public.agency_enquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Platform admins read agency enquiries" ON public.agency_enquiries FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));
CREATE INDEX agency_enquiries_created_at_idx ON public.agency_enquiries (created_at DESC);
CREATE TRIGGER agency_enquiries_updated_at BEFORE UPDATE ON public.agency_enquiries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();