import { useState } from 'react';
import { Link } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { WorkspaceDrawer } from '@/components/workspace/WorkspaceDrawer';
import { InlineError } from '@/components/ui/editorial';
import { supabase } from '@/integrations/supabase/client';
import { OWNER_PACKS, bestValuePack, formatAgencyMoney, type AgencyPack } from '@/lib/agencyPricing';

/** One row per pack: size, £ price, Buy. Best value comes from the pack list, not hard-coded. Shown on /design. */
export function PackList({ packs = OWNER_PACKS, busy, onBuy }: { packs?: AgencyPack[]; busy?: string | null; onBuy: (id: string) => void }) {
  const best = bestValuePack(packs);
  return (
    <ul className="space-y-2">
      {packs.map((p) => (
        <li key={p.id} className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${best?.id === p.id ? 'border-pop bg-mint-soft' : 'border-border bg-card'}`}>
          <div className="min-w-0">
            <p className="text-base font-medium">{p.credits.toLocaleString('en-GB')} credits</p>
            <p className="text-sm text-muted-foreground">{formatAgencyMoney(p.price.GBP, 'GBP')}{best?.id === p.id ? ' · Best value' : ''}</p>
          </div>
          <Button className="shrink-0" variant={best?.id === p.id ? 'default' : 'outline'} disabled={!!busy} onClick={() => onBuy(p.id)}>
            {busy === p.id ? 'Opening…' : 'Buy'}
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function TopUpSheet({ open, onOpenChange, canTopUp }: { open: boolean; onOpenChange: (o: boolean) => void; canTopUp: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buy = async (pack: string) => {
    setBusy(pack);
    setError(null);
    try {
      const { data, error: e } = await supabase.functions.invoke('create-checkout', {
        body: { kind: 'top_up', pack, returnUrl: window.location.origin },
      });
      if (e || !data?.url) { setError(data?.error || 'Could not open checkout.'); return; }
      window.location.href = data.url as string;
    } finally {
      setBusy(null);
    }
  };

  return (
    <WorkspaceDrawer open={open} onOpenChange={onOpenChange} title="Add credits" size="md">
      {canTopUp ? (
        <PackList busy={busy} onBuy={buy} />
      ) : (
        <p className="text-base">Top-ups come with Pro. <Link to="/pricing" className="font-medium underline underline-offset-4">Upgrade</Link></p>
      )}
      {error && <InlineError message={error} />}
    </WorkspaceDrawer>
  );
}
