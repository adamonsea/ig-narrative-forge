import { useEffect } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";

/** Error fallback for feed extras (Play, Sift): if anything breaks, readers land back on the same feed. */
export function BackToFeed() {
  const { slug } = useParams({ strict: false });
  const navigate = useNavigate();
  useEffect(() => {
    if (slug) navigate({ href: `/@${slug}`, replace: true });
    else navigate({ to: "/", replace: true });
  }, [slug, navigate]);
  return null;
}
