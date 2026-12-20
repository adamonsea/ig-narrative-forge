import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PRO_MONTHLY_CREDITS } from '@/lib/billing';
import { OWNER_PACK_FROM } from '@/lib/agencyPricing';
import { creditPriceList, scalingRows } from '@/lib/creditScaling';

import { usePictureReferenceSize } from '@/hooks/usePictureReferenceSize';
import { pictureCredits } from '@/lib/rateCard';

const fmt = (n: number) => n.toLocaleString('en-GB');

export function CreditScaleTable() {
  const [open, setOpen] = useState(false);
  const referenceSize = usePictureReferenceSize();
  const rows = scalingRows(pictureCredits({ tier: 'standard', references: true, smallerReferences: referenceSize.data }));
  const prices = creditPriceList(referenceSize.data);
  if (referenceSize.isPending) return <p role="status">Loading picture prices…</p>;
  if (referenceSize.isError) return <button onClick={() => void referenceSize.refetch()}>Retry picture prices</button>;

  return (
    <section aria-labelledby="credit-scale-heading" className="mx-auto mt-12 max-w-4xl rounded-3xl border border-white/10 bg-white/[0.035] p-6 md:p-8">
      <h2 id="credit-scale-heading" className="font-display text-2xl tracking-tight md:text-3xl">How far do {fmt(PRO_MONTHLY_CREDITS)} credits go?</h2>
      <p className="mt-3 text-white/65">Up to 1,500 stories a month, curated and published included. Credits are for pictures and extras.</p>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Likely monthly cost when every story gets a standard illustration</caption>
          <thead>
            <tr className="border-b border-white/10 text-white/50">
              <th scope="col" className="py-3 pr-4 font-normal">Illustrated stories a day</th>
              <th scope="col" className="py-3 pr-4 font-normal">A month</th>
              <th scope="col" className="py-3 text-right font-normal">Monthly cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.perMonth} className="border-b border-white/5 last:border-0">
                <td className="py-3 pr-4 text-white/85">{row.firstRow ? `Up to ${row.perDay}` : `About ${row.perDay}`}</td>
                <td className="py-3 pr-4 text-white/65">{fmt(row.perMonth)}</td>
                <td className={`py-3 text-right font-medium ${row.firstRow ? 'text-emerald-300' : 'text-white'}`}>£{row.cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-white/45">Based on a standard illustration with reference pictures on every story. Extra credits from £{OWNER_PACK_FROM.price.GBP / 100} for {OWNER_PACK_FROM.credits}, and they never expire.</p>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="credit-price-list"
        className="mt-6 inline-flex items-center gap-1.5 text-sm text-emerald-300 hover:text-emerald-200"
      >
        See all credit costs
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
        <div id="credit-price-list" className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Credit cost of each creative extra</caption>
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th scope="col" className="py-3 pr-4 font-normal">Use</th>
                <th scope="col" className="py-3 pr-4 font-normal">Credits each</th>
                <th scope="col" className="py-3 text-right font-normal">Per {fmt(PRO_MONTHLY_CREDITS)} credits</th>
              </tr>
            </thead>
            <tbody>
              {prices.map((row) => (
                <tr key={row.use} className="border-b border-white/5 last:border-0">
                  <td className="py-3 pr-4 text-white/85">{row.use}</td>
                  <td className="py-3 pr-4 text-white/65">{row.credits}</td>
                  <td className="py-3 text-right text-white">{fmt(row.perAllowance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
