import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { slackLinkInfo, slackLinkStart } from "@/lib/slack.functions";
import { AddToSlackButton } from "@/components/settings/AddToSlackButton";
import { CONNECT_TEXT } from "@/lib/slackConnect";

// The page a connect link opens, for someone with Slack rights and no Curatr account. It shows the feed's
// name and icon only; an invalid, used, expired or cancelled link shows one plain line.
export const Route = createFileRoute("/connect/slack/$token")({
  validateSearch: (search: Record<string, unknown>): { result?: string; why?: string } => ({
    ...(typeof search["result"] === "string" ? { result: search["result"] } : {}),
    ...(typeof search["why"] === "string" ? { why: search["why"].slice(0, 200) } : {}),
  }),
  loader: async ({ params }) => (params.token === "done" ? null : slackLinkInfo({ data: { token: params.token } })),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `Connect ${loaderData.feedName} to Slack` : "Connect to Slack" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ConnectSlack,
  errorComponent: () => <Shell><p className="text-base">{CONNECT_TEXT.invalidLink}</p></Shell>,
  notFoundComponent: () => <Shell><p className="text-base">{CONNECT_TEXT.invalidLink}</p></Shell>,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md space-y-6 rounded-xl border border-border bg-card p-6 sm:p-8">{children}</div>
    </main>
  );
}

function ConnectSlack() {
  const feed = Route.useLoaderData();
  const { token } = Route.useParams();
  const { result, why } = Route.useSearch();
  const start = useServerFn(slackLinkStart);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);

  if (result === "connected") return <Shell><h1 className="text-2xl font-semibold">Connected</h1><p className="text-base">New stories will appear in your Slack channel.</p></Shell>;
  if (result) return <Shell><h1 className="text-2xl font-semibold">Not connected</h1><p className="text-base">{why || CONNECT_TEXT.failed}</p></Shell>;
  if (!feed || gone) return <Shell><p className="text-base">{CONNECT_TEXT.invalidLink}</p></Shell>;

  const go = async () => {
    setBusy(true);
    try {
      const r = await start({ data: { token } });
      if (r.go) { window.location.assign(r.go); return; }
    } catch { /* shown as no longer valid */ }
    setBusy(false); setGone(true);
  };
  return (
    <Shell>
      <div className="flex items-center gap-3">
        {feed.icon && <img src={feed.icon} alt="" width={48} height={48} className="size-12 shrink-0 rounded-lg object-cover" />}
        <h1 className="min-w-0 text-2xl font-semibold">Connect {feed.feedName} to a Slack channel</h1>
      </div>
      <p className="text-base text-muted-foreground">New stories from this feed will be posted in the channel you pick, each with a link to read it.</p>
      <AddToSlackButton onClick={() => void go()} disabled={busy} className="w-full sm:w-auto" />
    </Shell>
  );
}
