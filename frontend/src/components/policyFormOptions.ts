// Shared option lists + helpers for the policy submission form.
// Values must stay identical to the admin web form so saved data matches.

export type Option = { label: string; value: string };

const opts = (values: string[]): Option[] => values.map((v) => ({ label: v, value: v }));

export const POLICY_TYPE_NORMAL_FULL = 'Normal Full (50% vadu Confirmation)';
export const POLICY_TYPE_NIL_DEP = 'Nil Dep';
export const POLICY_TYPE_THIRD_PARTY = 'Third Party (Third party vadu confirmation)';
export const POLICY_TYPE_OWN_DAMAGE = 'Own Damage only';

export const POLICY_TYPE_VALUES = [
  POLICY_TYPE_NORMAL_FULL,
  POLICY_TYPE_NIL_DEP,
  POLICY_TYPE_THIRD_PARTY,
  POLICY_TYPE_OWN_DAMAGE,
];

export const DEFAULT_POLICY_TYPE = POLICY_TYPE_NIL_DEP;

/** Map legacy saved policy type values to the current option values. */
export function normalizePolicyType(raw: any): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (POLICY_TYPE_VALUES.includes(s)) return s;
  const lower = s.toLowerCase();
  if (lower.includes('nil dep') || lower.includes('zero')) return POLICY_TYPE_NIL_DEP;
  if (lower === 'comprehensive' || lower.startsWith('normal full')) return POLICY_TYPE_NORMAL_FULL;
  if (lower === 'tp' || lower === 'third party (tp)' || lower.startsWith('third party')) return POLICY_TYPE_THIRD_PARTY;
  if (lower === 'od' || lower === 'own damage (od)' || lower.startsWith('own damage')) return POLICY_TYPE_OWN_DAMAGE;
  return s;
}

export const FUEL_TYPE_OPTIONS: Option[] = opts([
  'Only Petrol',
  'Petrol + External CNG',
  'Inbuilt CNG',
  'Diesel',
  'Electric',
]);

export const VEHICLE_CLASS_OPTIONS: Option[] = opts(['Private Vehicle', 'Commercial']);

export const VEHICLE_SUB_OPTIONS: Record<string, Option[]> = {
  'Private Vehicle': opts(['2W', 'LMV']),
  Commercial: opts(['PCV', 'GCV', 'Other']),
};

export const GCV_3W = '3W GCV - Loading Rixa';
export const GCV_HEAVY = 'LGV / MGV / HGV';
export const GCV_TYPE_OPTIONS: Option[] = opts([GCV_3W, GCV_HEAVY]);

/** LGV 0–7500, MGV 7501–12000, HGV above 12000 (kg). */
export function computeGvwClass(gvw: any): '' | 'LGV' | 'MGV' | 'HGV' {
  const s = String(gvw ?? '').replace(/,/g, '').trim();
  if (!s) return '';
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n <= 7500) return 'LGV';
  if (n <= 12000) return 'MGV';
  return 'HGV';
}

export const GVW_CLASS_RANGE: Record<string, string> = {
  LGV: '0–7,500 kg',
  MGV: '7,501–12,000 kg',
  HGV: 'above 12,000 kg',
};

export type VehicleSteps = {
  vehicleClass: string;
  vehicleSub: string;
  gcvType: string;
  gvw: string;
  gvwClass: string;
};

/** Combined legacy string, e.g. 'Commercial → GCV → MGV (GVW 9000 kg)'. */
export function buildVehicleType(s: Partial<VehicleSteps>): string {
  const parts: string[] = [];
  if (s.vehicleClass) parts.push(s.vehicleClass);
  if (s.vehicleClass && s.vehicleSub) parts.push(s.vehicleSub);
  if (s.vehicleSub === 'GCV' && s.gcvType) {
    if (s.gcvType === GCV_HEAVY) {
      const gvw = String(s.gvw ?? '').trim();
      const cls = s.gvwClass || computeGvwClass(gvw);
      parts.push(gvw && cls ? `${cls} (GVW ${gvw} kg)` : GCV_HEAVY);
    } else {
      parts.push(s.gcvType);
    }
  }
  return parts.join(' → ');
}

/** Derive the dependent steps from an old combined vehicleType string. */
export function deriveVehicleSteps(vehicleType: any, gvw?: any): VehicleSteps {
  const v = String(vehicleType ?? '');
  const g = String(gvw ?? '').trim();
  const empty: VehicleSteps = { vehicleClass: '', vehicleSub: '', gcvType: '', gvw: g, gvwClass: computeGvwClass(g) };
  if (!v) return empty;

  if (v.includes('Private')) {
    if (v.includes('2 Wheeler') || /\b2W\b/.test(v)) return { ...empty, vehicleClass: 'Private Vehicle', vehicleSub: '2W' };
    if (v.includes('LMV')) return { ...empty, vehicleClass: 'Private Vehicle', vehicleSub: 'LMV' };
    return { ...empty, vehicleClass: 'Private Vehicle' };
  }
  if (v.includes('(PCV)') || v.includes('→ PCV')) return { ...empty, vehicleClass: 'Commercial', vehicleSub: 'PCV' };
  if (v.includes('3W GCV')) return { ...empty, vehicleClass: 'Commercial', vehicleSub: 'GCV', gcvType: GCV_3W };
  if (v.includes(GCV_HEAVY) || /\b(LGV|MGV|HGV)\b/.test(v)) {
    let gv = g;
    if (!gv) {
      const m = v.match(/GVW\s*([\d,]+)/i);
      if (m) gv = m[1].replace(/,/g, '');
    }
    return { ...empty, vehicleClass: 'Commercial', vehicleSub: 'GCV', gcvType: GCV_HEAVY, gvw: gv, gvwClass: computeGvwClass(gv) };
  }
  if (/MISC|Other|Tractor|Trailer/i.test(v)) return { ...empty, vehicleClass: 'Commercial', vehicleSub: 'Other' };
  if (v.includes('→ GCV') || v.includes('(GCV)')) return { ...empty, vehicleClass: 'Commercial', vehicleSub: 'GCV' };
  if (v.includes('Commercial')) return { ...empty, vehicleClass: 'Commercial' };
  return empty;
}
