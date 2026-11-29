import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { buildFeedManifest, feedInstallBranding } from '@/lib/feedManifest';
import { feedManifestTopic } from '@/lib/shareMeta';

const handle = z.string().min(1).max(60).regex(/^[a-zA-Z0-9-]+$/);

export const Route = createFileRoute('/feed/$slug/manifest.webmanifest')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const parsed = handle.safeParse(params.slug);
        if (!parsed.success) return new Response('Invalid feed handle', { status: 400, headers: { 'Cache-Control': 'no-store' } });
        const topic = await feedManifestTopic(parsed.data.toLowerCase());
        if (!topic) return new Response('Feed not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        return Response.json(buildFeedManifest(feedInstallBranding(topic), new URL(request.url).origin), {
          headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' },
        });
      },
    },
  },
});