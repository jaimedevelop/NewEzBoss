import type { PricingProfile } from '../../../../services/inventory/labor/labor.types';

export const UNIT_LABELS: Record<string, string> = {
    sqft: 'sq ft',
    lnft: 'ln ft',
    each: 'each',
    hours: 'hr',
};

const fmt = (n: number) => `$${n.toFixed(2)}`;

type PreviewProfile = Pick<PricingProfile, 'strategy' | 'unit' | 'baseRate' | 'minimumCharge' | 'includedUnits' | 'overageRate'>;

export function buildClientPricingPreview(profile: PreviewProfile, materials: number): string {
    const materialsCharge = materials > 0 ? ` + ${fmt(materials)} materials` : '';
    switch (profile.strategy) {
        case 'flat':
            return materials > 0
                ? `${fmt(profile.baseRate + materials)} total (includes ${fmt(materials)} materials)`
                : `${fmt(profile.baseRate)} flat charge`;
        case 'tiered': {
            const unit = profile.unit ? UNIT_LABELS[profile.unit] ?? profile.unit : 'units';
            const included = profile.includedUnits ?? 0;
            const overage = profile.overageRate ?? 0;
            return included > 0
                ? `${fmt(profile.baseRate)} for ≤${included} ${unit}, then +${fmt(overage)}/${unit}${materialsCharge}`
                : `${fmt(profile.baseRate)} base, +${fmt(overage)}/${unit} overage${materialsCharge}`;
        }
        case 'measured': {
            const unit = profile.unit ? UNIT_LABELS[profile.unit] ?? profile.unit : 'units';
            const min = profile.minimumCharge;
            return min
                ? `${fmt(profile.baseRate)}/${unit} (min ${fmt(min)})${materialsCharge}`
                : `${fmt(profile.baseRate)}/${unit}${materialsCharge}`;
        }
        case 'hourly_passthrough':
            return `${fmt(profile.baseRate)}/hr passthrough${materialsCharge}`;
        default:
            return `${fmt(profile.baseRate)}`;
    }
}
