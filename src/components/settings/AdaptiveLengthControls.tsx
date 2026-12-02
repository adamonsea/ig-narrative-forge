import { useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { ADAPTIVE_CARD_RANGE, updateAdaptiveCardLimits, type AdaptiveCardLimits } from '@/lib/storyLength';

export function AdaptiveLengthControls({ value, onChange, disabled = false }: {
  value: AdaptiveCardLimits;
  onChange: (value: AdaptiveCardLimits) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState({ minCards: String(value.minCards), maxCards: String(value.maxCards) });
  useEffect(() => {
    setDraft({ minCards: String(value.minCards), maxCards: String(value.maxCards) });
  }, [value.minCards, value.maxCards]);

  const commit = (field: keyof AdaptiveCardLimits) => {
    const number = Number(draft[field]);
    if (!draft[field].trim() || !Number.isFinite(number)) {
      setDraft({ minCards: String(value.minCards), maxCards: String(value.maxCards) });
      return;
    }
    const next = updateAdaptiveCardLimits(value, field, number);
    setDraft({ minCards: String(next.minCards), maxCards: String(next.maxCards) });
    if (next.minCards !== value.minCards || next.maxCards !== value.maxCards) onChange(next);
  };

  return <div className="grid grid-cols-2 gap-4">
    {(['minCards', 'maxCards'] as const).map(field => <div key={field} className="space-y-2">
      <label htmlFor={`${id}-${field}`} className="block text-sm text-muted-foreground">{field === 'minCards' ? 'Minimum' : 'Maximum'}</label>
      <Input id={`${id}-${field}`} aria-label={field === 'minCards' ? 'Minimum cards' : 'Maximum cards'} type="number"
        min={ADAPTIVE_CARD_RANGE.min} max={ADAPTIVE_CARD_RANGE.max} step={1} disabled={disabled}
        value={draft[field]} onChange={event => setDraft(previous => ({ ...previous, [field]: event.target.value }))}
        onBlur={() => commit(field)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
        className="h-11 w-24 text-base md:text-base" />
    </div>)}
  </div>;
}