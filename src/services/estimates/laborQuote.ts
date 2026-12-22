import type { LaborItem, PricingProfile } from '../inventory/labor/labor.types';
import { laborMaterialSubtotal } from '../inventory/labor/materialPricing';

export const strategyNames = { flat: 'Flat rate', tiered: 'Tiered', measured: 'Measured', hourly_passthrough: 'Hourly' };
export const measureNames = { sqft: 'sq ft', lnft: 'lin ft', hours: 'hr', each: 'each' };

export interface LaborQuote {
  profile: PricingProfile;
  fixedCharges: number;
  scope: number;
}

export function selectProfile(labor: LaborItem, id?: string) {
  const profiles = labor.pricingProfiles ?? [];
  return id ? profiles.find(p => p.id === id) : profiles.find(p => p.isDefault) ?? profiles[0];
}

export function quoteUnit(p: PricingProfile) {
  if (p.strategy === 'flat') return 'jobs';
  if (p.strategy === 'hourly_passthrough') return 'hr';
  return p.unit && measureNames[p.unit];
}

export function initialScope(labor: LaborItem, p: PricingProfile) {
  const hours = quoteUnit(p) === 'hr' && (labor.estimatedHours ?? p.defaultEstimatedHours);
  return Number(hours) || (p.strategy === 'tiered' && p.includedUnits) || 1;
}

export function makeQuote(labor: LaborItem, profile: PricingProfile, scope: number): LaborQuote {
  const { id, name, strategy, unit, baseRate, minimumCharge, includedUnits, overageRate } = profile;
  return {
    profile: { id, name, strategy, unit, baseRate, minimumCharge, includedUnits, overageRate },
    scope, fixedCharges: laborMaterialSubtotal(labor.materialEntries)
  };
}

// A measured package is one billable job. Its scope is independent of line count.
export function quotePrice({ profile: p, scope, fixedCharges }: LaborQuote) {
  if (!quoteUnit(p) || !Number.isFinite(scope) || scope <= 0) return undefined;
  let price: number;
  switch (p.strategy) {
    case 'flat': price = p.baseRate; break;
    case 'tiered': {
      const extra = Math.max(0, scope - (p.includedUnits ?? 0));
      if (extra && p.overageRate == null) return undefined;
      price = p.baseRate + extra * (p.overageRate ?? 0);
      break;
    }
    case 'measured': price = Math.max(p.minimumCharge ?? 0, scope * p.baseRate); break;
    case 'hourly_passthrough': price = scope * p.baseRate; break;
    default: return undefined;
  }
  const cents = Math.round((price + fixedCharges) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents / 100 : undefined;
}

export function scopeLabel(q: LaborQuote) {
  return q.scope + ' ' + quoteUnit(q.profile);
}

export function quoteDescription(description: string, q: LaborQuote, previous?: LaborQuote) {
  const suffix = (value: LaborQuote) => value.profile.name + ' (' + scopeLabel(value) + ')';
  const text = previous && description.endsWith(suffix(previous))
    ? description.slice(0, -suffix(previous).length).trimEnd() : description;
  return [text, suffix(q)].filter(Boolean).join('\n');
}
