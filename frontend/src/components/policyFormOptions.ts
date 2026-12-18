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

export const VC_PRIVATE = 'Private Vehicle';
export const VC_COMMERCIAL = 'Commercial Vehicle';
export const VC_GCV = 'GCV - Goods Carrying / Loading Vehicle';
export const VC_OTHER = 'Other / MISC D';

export const VEHICLE_CLASS_OPTIONS: Option[] = opts([VC_PRIVATE, VC_COMMERCIAL, VC_GCV, VC_OTHER]);

export const GCV_3W = '3W GCV - Loading Rixa';
export const GCV_HEAVY = 'LGV / MGV / HGV';
export const PCV_BUS = 'Bus (Passenger, Staff, School Bus)';

export const VEHICLE_SUB_OPTIONS: Record<string, Option[]> = {
  [VC_PRIVATE]: opts(['2W', 'LMV']),
  [VC_COMMERCIAL]: opts(['3W', 'Taxi / Maxi', PCV_BUS]),
  [VC_GCV]: opts([GCV_3W, GCV_HEAVY, 'Commercial Tractor']),
  [VC_OTHER]: opts(['Agriculture Tractor', 'Trailer', 'Other Vehicle']),
};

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
  gvw: string;
  gvwClass: string;
};

/** True when a Gujarat Permit is compulsory / its expiry should be shown. */
export function needsGujaratPermit(s: Partial<VehicleSteps>): boolean {
  if (s.vehicleClass === VC_COMMERCIAL) return true;
  return s.vehicleClass === VC_GCV && Number(String(s.gvw ?? '').replace(/,/g, '') || 0) > 3000;
}

/** CF + National Permit expiry apply to Commercial Vehicle and GCV. */
export function needsCfAndNationalPermit(s: Partial<VehicleSteps>): boolean {
  return s.vehicleClass === VC_COMMERCIAL || s.vehicleClass === VC_GCV;
}

/** Combined string, e.g. 'GCV - Goods Carrying / Loading Vehicle → LGV / MGV / HGV → MGV (GVW 9000 kg)'. */
export function buildVehicleType(s: Partial<VehicleSteps>): string {
  const parts: string[] = [];
  if (s.vehicleClass) parts.push(s.vehicleClass);
  if (s.vehicleClass && s.vehicleSub) {
    parts.push(s.vehicleSub);
    if (s.vehicleSub === GCV_HEAVY) {
      const gvw = String(s.gvw ?? '').trim();
      const cls = s.gvwClass || computeGvwClass(gvw);
      if (gvw && cls) parts.push(`${cls} (GVW ${gvw} kg)`);
    }
  }
  return parts.join(' → ');
}

function subFromText(v: string): { vehicleClass: string; vehicleSub: string } | null {
  if (v.includes('3W GCV') || /loading rixa/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: GCV_3W };
  if (v.includes(GCV_HEAVY) || /\b(LGV|MGV|HGV)\b/.test(v)) return { vehicleClass: VC_GCV, vehicleSub: GCV_HEAVY };
  if (/commercial tractor/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: 'Commercial Tractor' };
  if (/agricultur/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Agriculture Tractor' };
  if (/trailer/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Trailer' };
  if (/other vehicle/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Other Vehicle' };
  if (/\bbus\b/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_BUS };
  if (/taxi|maxi/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: 'Taxi / Maxi' };
  if (/\(PCV\)\s*→\s*3W|→\s*3W\b/.test(v) && !v.includes('GCV')) return { vehicleClass: VC_COMMERCIAL, vehicleSub: '3W' };
  return null;
}

function gvwFrom(v: string, g: string): string {
  if (g) return g;
  const m = v.match(/GVW\s*([\d,]+)/i);
  return m ? m[1].replace(/,/g, '') : '';
}

/**
 * Derive the 2-step vehicle category from saved data: current keys, the previous 3-step keys
 * (vehicleClass 'Commercial' + vehicleSub PCV/GCV/Other + gcvType), or an old combined vehicleType string.
 */
export function deriveVehicleSteps(fd: any): VehicleSteps {
  const d = fd || {};
  const v = String(d.vehicleType ?? '');
  const g = String(d.gvw ?? '').trim();
  const make = (vehicleClass: string, vehicleSub: string, gvw = ''): VehicleSteps => {
    const gv = vehicleSub === GCV_HEAVY ? gvw : '';
    return { vehicleClass, vehicleSub, gvw: gv, gvwClass: computeGvwClass(gv) };
  };
  const cls = String(d.vehicleClass ?? '');
  const sub = String(d.vehicleSub ?? '');

  // Current shape
  if (VEHICLE_SUB_OPTIONS[cls]) {
    const valid = VEHICLE_SUB_OPTIONS[cls].some((o) => o.value === sub) ? sub : '';
    return make(cls, valid, g);
  }

  // Previous 3-step shape
  if (cls === 'Commercial') {
    if (sub === 'GCV') {
      const t = String(d.gcvType ?? '');
      if (t === GCV_3W) return make(VC_GCV, GCV_3W);
      if (t === GCV_HEAVY) return make(VC_GCV, GCV_HEAVY, gvwFrom(v, g));
      const fromText = subFromText(v);
      return fromText && fromText.vehicleClass === VC_GCV ? make(VC_GCV, fromText.vehicleSub, gvwFrom(v, g)) : make(VC_GCV, '');
    }
    if (sub === 'PCV') {
      const fromText = subFromText(v);
      return fromText && fromText.vehicleClass === VC_COMMERCIAL ? make(VC_COMMERCIAL, fromText.vehicleSub) : make(VC_COMMERCIAL, '');
    }
    if (sub === 'Other') {
      const fromText = subFromText(v);
      if (fromText && (fromText.vehicleClass === VC_OTHER || fromText.vehicleSub === 'Commercial Tractor')) {
        return make(fromText.vehicleClass, fromText.vehicleSub);
      }
      return make(VC_OTHER, '');
    }
  }

  // Legacy combined strings
  if (!v) return make('', '');
  if (v.includes('Private')) {
    if (v.includes('2 Wheeler') || /\b2W\b/.test(v)) return make(VC_PRIVATE, '2W');
    if (v.includes('LMV')) return make(VC_PRIVATE, 'LMV');
    return make(VC_PRIVATE, '');
  }
  const fromText = subFromText(v);
  if (fromText) return make(fromText.vehicleClass, fromText.vehicleSub, gvwFrom(v, g));
  if (v.includes('(PCV)') || v.includes('→ PCV')) return make(VC_COMMERCIAL, '');
  if (v.includes('GCV')) return make(VC_GCV, '');
  if (/MISC|Other/i.test(v)) return make(VC_OTHER, '');
  if (v.includes('Commercial')) return make(VC_COMMERCIAL, '');
  return make('', '');
}

// ---- Payments ----
export const CREDIT_PAYMENT_MODES = ['credit', 'staff_salary', 'policy_api_ne_payment_levu', 'link_ready_rakhvi'];
export const CHEQUE_PAYMENT_MODES = ['customer_cheque', 'cheque_torque_ac'];
export const isCreditMode = (m: any) => CREDIT_PAYMENT_MODES.includes(String(m ?? '').toLowerCase());
export const isChequeMode = (m: any) => CHEQUE_PAYMENT_MODES.includes(String(m ?? '').toLowerCase());

/** Document category for the cheque photo (required for cheque payment modes). */
export const CHEQUE_PHOTO_CATEGORY = 'CHEQUE_PHOTO';
