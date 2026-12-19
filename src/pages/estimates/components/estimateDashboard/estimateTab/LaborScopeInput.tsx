import { useState } from 'react';
import { quotePrice, quoteUnit, type LaborQuote } from '../../../../../services/estimates/laborQuote';

export function LaborScopeInput({ quote, onChange }: {
  quote: LaborQuote;
  onChange: (next: LaborQuote, price: number) => void;
}) {
  const [text, setText] = useState<string>();
  const value = text ?? String(quote.scope);
  const invalid = quotePrice({ ...quote, scope: Number(value) }) == null;
  return (
    <label className="block text-right text-xs">
      <input className="w-full rounded border px-1 py-2 text-right text-sm"
        type="text" inputMode="decimal" aria-label={'Quantity in ' + quoteUnit(quote.profile)}
        value={value} aria-invalid={invalid} onBlur={() => setText(undefined)}
        onChange={event => {
          const raw = event.target.value;
          if (!/^\d*\.?\d*$/.test(raw)) return;
          setText(raw);
          const next = { ...quote, scope: Number(raw) };
          const price = quotePrice(next);
          if (price != null) onChange(next, price);
        }} />
      {quoteUnit(quote.profile)}
      {invalid && <span className="block text-red-700">Enter a priced quantity above zero</span>}
    </label>
  );
}
