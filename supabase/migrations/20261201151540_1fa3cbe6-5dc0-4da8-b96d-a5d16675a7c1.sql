CREATE OR REPLACE FUNCTION public.set_event_cluster_look(p_cluster_id uuid, p_pinned boolean, p_art_category text, p_art_image_url text, p_accent_color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t uuid;
BEGIN
  SELECT topic_id INTO t FROM public.topic_event_clusters WHERE id = p_cluster_id;
  IF t IS NULL OR NOT public.can_manage_topic(t) THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF nullif(p_art_image_url,'') IS NOT NULL
     AND p_art_image_url !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/visuals/event-groups/' || t::text || '/') THEN
    RAISE EXCEPTION 'bad image';
  END IF;
  IF p_pinned THEN UPDATE public.topic_event_clusters SET pinned=false WHERE topic_id=t AND id<>p_cluster_id AND pinned; END IF;
  UPDATE public.topic_event_clusters SET pinned=coalesce(p_pinned,false), art_category=nullif(p_art_category,''),
    art_image_url=nullif(p_art_image_url,''), accent_color=nullif(p_accent_color,''), updated_at=now()
  WHERE id=p_cluster_id;
END $$;