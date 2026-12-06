CREATE TABLE public.source_heal_attempts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), topic_id uuid NOT NULL REFERENCES public.topics(id), source_id uuid REFERENCES public.content_sources(id), source_url text NOT NULL, status text NOT NULL DEFAULT 'reading', method text, found integer NOT NULL DEFAULT 0, firecrawl_used boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.source_heal_attempts TO authenticated; GRANT ALL ON public.source_heal_attempts TO service_role;
ALTER TABLE public.source_heal_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY source_heal_owner_read ON public.source_heal_attempts FOR SELECT TO authenticated USING (public.can_manage_topic(topic_id));
CREATE INDEX source_heal_by_source ON public.source_heal_attempts(topic_id, source_id, created_at DESC);
CREATE OR REPLACE FUNCTION public.claim_source_heal(p_topic_id uuid,p_source_id uuid,p_url text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE k uuid; BEGIN
 IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not allowed'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('source-heal:'||p_topic_id::text||':'||COALESCE(p_source_id::text,p_url)));
 IF NOT EXISTS(SELECT 1 FROM topics WHERE id=p_topic_id AND is_active AND NOT COALESCE(is_archived,false)) THEN RETURN NULL; END IF;
 IF p_source_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM content_sources c WHERE c.id=p_source_id AND c.is_active AND NOT c.is_own AND ((c.topic_id=p_topic_id AND NOT EXISTS(SELECT 1 FROM topic_sources x WHERE x.topic_id=p_topic_id AND x.source_id=c.id AND NOT x.is_active)) OR EXISTS(SELECT 1 FROM topic_sources x WHERE x.topic_id=p_topic_id AND x.source_id=c.id AND x.is_active))) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM source_heal_attempts WHERE topic_id=p_topic_id AND source_id IS NOT DISTINCT FROM p_source_id AND (p_source_id IS NOT NULL OR source_url=p_url) AND created_at>now()-interval '1 day') OR (SELECT count(*) FROM source_heal_attempts WHERE topic_id=p_topic_id AND source_id IS NOT DISTINCT FROM p_source_id AND (p_source_id IS NOT NULL OR source_url=p_url) AND created_at>now()-interval '7 days')>=3 THEN RETURN NULL; END IF;
 INSERT INTO source_heal_attempts(topic_id,source_id,source_url) VALUES(p_topic_id,p_source_id,p_url) RETURNING id INTO k; RETURN k; END $$;
REVOKE ALL ON FUNCTION public.claim_source_heal(uuid,uuid,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.claim_source_heal(uuid,uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_source_heal_firecrawl(p_attempt uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not allowed'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('source-heal-firecrawl'));
 IF (SELECT count(*) FROM source_heal_attempts WHERE firecrawl_used AND created_at>=date_trunc('day',now()))>=10 THEN RETURN false; END IF;
 UPDATE source_heal_attempts SET firecrawl_used=true,updated_at=now() WHERE id=p_attempt AND NOT firecrawl_used AND status='reading' AND created_at>=date_trunc('day',now()); RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION public.reserve_source_heal_firecrawl(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.reserve_source_heal_firecrawl(uuid) TO service_role;