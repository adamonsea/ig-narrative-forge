import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

const handle = z.string().min(1).max(60).regex(/^[a-zA-Z0-9-]+$/);
export const Route = createFileRoute('/feed/$slug/install-icon-192.png')({
  server: { handlers: {
    GET: async ({ request, params }) => {
      const parsed = handle.safeParse(params.slug);
      if (!parsed.success) return new Response('Invalid feed handle', { status: 400 });
      const { feedInstallIconResponse } = await import('@/lib/feedInstallIcon.server');
      return feedInstallIconResponse(request, parsed.data.toLowerCase(), 192);
    },
  } },
});