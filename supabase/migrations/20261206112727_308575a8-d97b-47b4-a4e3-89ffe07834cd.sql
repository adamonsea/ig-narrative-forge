CREATE OR REPLACE FUNCTION public.can_view_source_repairs(p_topic_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF (SELECT auth.uid()) IS NULL THEN RETURN false; END IF;
 RETURN public.can_manage_topic(p_topic_id);
END $$;
REVOKE ALL ON FUNCTION public.can_view_source_repairs(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_view_source_repairs(uuid) TO authenticated,service_role;
ALTER POLICY source_heal_owner_read ON public.source_heal_attempts USING (public.can_view_source_repairs(topic_id));
-- Real owner IDs, simulated claims, no accounts/emails. The subtransaction always rolls back.
DO $test$ DECLARE a uuid; b uuid; fa uuid; fb uuid; n integer; BEGIN
 SELECT id,created_by INTO fa,a FROM topics WHERE created_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM user_roles WHERE user_id=topics.created_by AND role IN ('admin','superadmin')) LIMIT 1;
 SELECT id,created_by INTO fb,b FROM topics WHERE created_by IS NOT NULL AND created_by<>a AND NOT EXISTS(SELECT 1 FROM user_roles WHERE user_id=topics.created_by AND role IN ('admin','superadmin')) LIMIT 1;
 IF fa IS NULL OR fb IS NULL THEN RAISE EXCEPTION 'Two existing owners required'; END IF;
 INSERT INTO source_heal_attempts(topic_id,source_url) VALUES(fa,'https://zztest.example/resilience-a'),(fb,'https://zztest.example/resilience-b');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',a::text,true); PERFORM set_config('request.jwt.claim.role','authenticated',true);
 SET LOCAL ROLE authenticated;
 SELECT count(*) INTO n FROM source_heal_attempts WHERE source_url='https://zztest.example/resilience-a'; IF n<>1 THEN RAISE EXCEPTION 'Owner cannot read own repair'; END IF;
 SELECT count(*) INTO n FROM source_heal_attempts WHERE source_url='https://zztest.example/resilience-b'; IF n<>0 THEN RAISE EXCEPTION 'Cross-owner repair visible'; END IF;
 BEGIN PERFORM claim_source_heal(fa,NULL,'https://zztest.example/claim'); RAISE EXCEPTION 'Owner could claim system work'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM reserve_source_heal_firecrawl(gen_random_uuid()); RAISE EXCEPTION 'Owner could spend system budget'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO source_heal_attempts(topic_id,source_url) VALUES(fa,'https://zztest.example/write'); RAISE EXCEPTION 'Owner could write repair history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE EXCEPTION 'zztest_resilience_pass:5';
EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'zztest_resilience_pass:5' THEN RAISE; END IF; RAISE NOTICE 'Source repair isolation: 5/5 passed; fixtures rolled back'; END $test$;