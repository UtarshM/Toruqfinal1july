// Shared option lists + helpers for the policy submission form.
// Values must stay identical to the admin web form so saved data matches.

export type Option = { label: string; value: string };

const opts = (values: string[]): Option[] => values.map((v) => ({ label: v, value: v }));

export const POLICY_TYPE_NORMAL_FULL = 'Normal Full (50%)';
export const POLICY_TYPE_NIL_DEP_100 = 'Nil Dep with 100% IMT 23';
export const POLICY_TYPE_NIL_DEP_50 = 'Nil Dep with 50% IMT 23';
/** @deprecated no longer an option; saved values map to Third Party. */
export const POLICY_TYPE_TP_OWNER_PA = 'Third Party with Owner PA';
export const POLICY_TYPE_THIRD_PARTY = 'Third Party';
/** @deprecated kept for older imports; same as the 100% Nil Dep option. */
export const POLICY_TYPE_NIL_DEP = POLICY_TYPE_NIL_DEP_100;

export const POLICY_TYPE_VALUES = [
  POLICY_TYPE_NORMAL_FULL,
  POLICY_TYPE_NIL_DEP_100,
  POLICY_TYPE_NIL_DEP_50,
  POLICY_TYPE_THIRD_PARTY,
];

export const POLICY_TYPE_OPTIONS: Option[] = opts(POLICY_TYPE_VALUES);

export const DEFAULT_POLICY_TYPE = POLICY_TYPE_NIL_DEP_100;

/**
 * Map legacy saved policy type values to the current option values.
 * Own Damage values are kept as-is (shown as an extra "(old)" option) so data isn't lost.
 */
export function normalizePolicyType(raw: any): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (POLICY_TYPE_VALUES.includes(s)) return s;
  const lower = s.toLowerCase();
  if (lower === 'comprehensive' || lower.startsWith('normal full')) return POLICY_TYPE_NORMAL_FULL;
  if (lower.includes('nil') && lower.includes('50')) return POLICY_TYPE_NIL_DEP_50;
  if (lower.includes('nil dep') || lower.includes('zero') || lower.includes('100')) return POLICY_TYPE_NIL_DEP_100;
  if (lower.includes('owner pa')) return POLICY_TYPE_THIRD_PARTY;
  if (lower === 'tp' || lower === 'third party (tp)' || lower.startsWith('third party')) return POLICY_TYPE_THIRD_PARTY;
  return s;
}

/** Third Party rates are typed by hand for now; every other type gets its rate from the Rate Calculator. */
export const isManualRate = (policyType: any): boolean => normalizePolicyType(policyType) === POLICY_TYPE_THIRD_PARTY;
export const rateLabel = (policyType: any): string => (isManualRate(policyType) ? 'Third Party Rate' : 'Approved Rate');

/** Label for the people reviewing the form: also says when staff typed over the calculated rate. */
export const reviewRateLabel = (fd: any): string =>
  !isManualRate(fd?.policyType) && fd?.rateEdited ? 'Approved Rate (edited by hand)' : rateLabel(fd?.policyType);

/** Set the rate by hand. Rs from Customer follows while it still equals the rate; an amount staff typed stays. */
export const withEditedRate = (fd: any, rate: string, rateEdited: boolean) => ({
  ...fd,
  rate,
  rateEdited,
  rsFromCustomer: String(fd.rsFromCustomer ?? '').trim() === String(fd.rate ?? '').trim() ? rate : fd.rsFromCustomer,
});

export const CUSTOMER_CATEGORY_OPTIONS: Option[] = opts([
  'OPC-Our Premium Customer',
  'SVC Single Vehicle Customer',
  'MVC Multiple Vehicle Customer',
  'FC- Firm/Company',
  'Sub- Sub Agent',
  'BDG- Broker/Dealer/Garage',
]);

/** Policy type options plus the saved value as an "(old)" option when it isn't one of the current ones. */
export function policyTypeOptionsFor(current: any): Option[] {
  const v = String(current ?? '').trim();
  if (!v || POLICY_TYPE_VALUES.includes(v)) return POLICY_TYPE_OPTIONS;
  return [...POLICY_TYPE_OPTIONS, { label: `${v} (old)`, value: v }];
}

const NCB_INSPECTION_POLICY_TYPES = [POLICY_TYPE_NORMAL_FULL, POLICY_TYPE_NIL_DEP_100, POLICY_TYPE_NIL_DEP_50];
/** NCB applies only to Normal Full and the two Nil Dep types. */
export const showsNcb = (policyType: any) => NCB_INSPECTION_POLICY_TYPES.includes(String(policyType ?? ''));
/** Inspection applies only to Normal Full and the two Nil Dep types. */
export const showsInspection = (policyType: any) => NCB_INSPECTION_POLICY_TYPES.includes(String(policyType ?? ''));

// ---- NCB ----
export const NCB_WITH = 'With NCB';
export const NCB_WITHOUT = 'Without NCB';
export const NCB_STATUS_OPTIONS: Option[] = opts([NCB_WITH, NCB_WITHOUT]);
export const NCB_REASON_OPTIONS: Option[] = opts([
  'RC Based',
  'Claim in PYP',
  'Name Transfer in PYP',
  'New Name thi Insurance karvo',
]);

/** ncbStatus from saved data, falling back to the legacy lowercase `ncb` key. */
export function normalizeNcbStatus(fd: any): string {
  const st = String(fd?.ncbStatus ?? '').trim();
  if (st === NCB_WITH || st === NCB_WITHOUT) return st;
  const legacy = String(fd?.ncb ?? '').trim().toLowerCase();
  if (legacy === 'with ncb' || legacy === 'yes') return NCB_WITH;
  if (legacy === 'without ncb' || legacy === 'no') return NCB_WITHOUT;
  return '';
}

// ---- Inspection ----
export const INSPECTION_NA = 'N.A';
export const INSPECTION_STATUS_OPTIONS: Option[] = opts([
  INSPECTION_NA,
  'Approved without Declaration',
  'Approved on Declaration',
]);

export function normalizeInspectionStatus(raw: any): string {
  const s = String(raw ?? '').trim();
  if (!s || s === 'Not Applicable' || s === 'Not Required' || s.toLowerCase() === 'n.a' || s.toLowerCase() === 'n.a.') return INSPECTION_NA;
  if (s === 'Approved') return 'Approved without Declaration';
  return s;
}

// ---- Body type ----
export const BODY_TYPE_OPTIONS: Option[] = opts(['As per RC Book', 'As per Actual Vehicle']);

export const FUEL_TYPE_OPTIONS: Option[] = opts([
  'Only Petrol',
  'Petrol + External CNG',
  'Inbuilt CNG',
  'Diesel',
  'Electric',
]);

export const VC_PRIVATE = 'Private Vehicle';
export const VC_COMMERCIAL = 'Commercial Vehicle';
export const VC_REMAINING = 'Remaining Vehicles';
/** Legacy classes (no longer options) — GCV maps to Commercial, Other / MISC D to Remaining. */
export const VC_GCV = 'GCV - Goods Carrying / Loading Vehicle';
export const VC_OTHER = 'Other / MISC D';

export const VEHICLE_CLASS_OPTIONS: Option[] = opts([VC_PRIVATE, VC_COMMERCIAL, VC_REMAINING]);

export const PCV_3W = '3W (Passenger)';
export const PCV_TAXI = 'Taxi (upto 6+1 Seater)';
export const PCV_BUS = 'Passenger Bus (above 6+1 Seater)';
export const PCV_SCHOOL_BUS = 'School Bus';
export const GCV_3W = '3W GCV - Loading Rixa';
export const GCV_HEAVY = 'LGV / MGV / HGV';
export const GCV_TRACTOR = 'Commercial Tractor';
/** Legacy sub values (no longer options). */
export const LEGACY_PCV_BUS = 'Bus (Passenger, Staff, School Bus)';
export const LEGACY_TAXI_MAXI = 'Taxi / Maxi';

export const PASSENGER_SUBS = [PCV_3W, PCV_TAXI, PCV_BUS, PCV_SCHOOL_BUS];
export const GOODS_SUBS = [GCV_3W, GCV_HEAVY, GCV_TRACTOR];
export const REMAINING_SUBS = ['Agriculture Tractor', 'Trailer / Trolley', 'Ambulance / Hearses'];

/** Dropdown label for a vehicle sub: commercial subs show their group (PCV / GCV). The saved value has no prefix. */
export function vehicleSubLabel(value: string): string {
  if (PASSENGER_SUBS.includes(value)) return `PCV · ${value}`;
  if (GOODS_SUBS.includes(value)) return `GCV · ${value}`;
  return value;
}

/** Goods subs (3W GCV, LGV / MGV / HGV, Commercial Tractor) need a GVW entry. */
export const isGoodsSub = (sub: any): boolean => GOODS_SUBS.includes(String(sub ?? ''));

const subOpts = (values: string[]): Option[] => values.map((v) => ({ label: vehicleSubLabel(v), value: v }));

export const VEHICLE_SUB_OPTIONS: Record<string, Option[]> = {
  [VC_PRIVATE]: subOpts(['2W', 'LMV']),
  [VC_COMMERCIAL]: subOpts([...PASSENGER_SUBS, ...GOODS_SUBS]),
  [VC_REMAINING]: subOpts(REMAINING_SUBS),
};

/** All "class → sub" combinations. */
export const VEHICLE_TYPE_COMBINED: string[] = Object.entries(VEHICLE_SUB_OPTIONS).flatMap(([c, subs]) =>
  subs.map((o) => `${c} → ${o.value}`),
);

const subOwner = (sub: string): string =>
  Object.keys(VEHICLE_SUB_OPTIONS).find((c) => VEHICLE_SUB_OPTIONS[c].some((o) => o.value === sub)) || '';

/**
 * Map any saved class/sub pair (current or legacy) onto the current options.
 * `text` is the saved combined vehicleType, used to tell a School Bus apart.
 */
export function mapLegacyVehicle(cls: string, sub: string, text = ''): { vehicleClass: string; vehicleSub: string } {
  let c = cls;
  if (c === VC_GCV || c === 'Commercial') c = VC_COMMERCIAL;
  const owner = subOwner(sub);
  if (owner && (c !== VC_PRIVATE || owner === VC_PRIVATE)) return { vehicleClass: owner, vehicleSub: sub };
  const schoolText = `${sub} ${text}`.split(LEGACY_PCV_BUS).join('');
  if (sub === '3W' && c !== VC_PRIVATE) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_3W };
  if (/taxi|maxi/i.test(sub)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_TAXI };
  if (/\bbus\b/i.test(sub)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: /school/i.test(schoolText) ? PCV_SCHOOL_BUS : PCV_BUS };
  if (/agricultur/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Agriculture Tractor' };
  if (/trailer|trolley/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Trailer / Trolley' };
  if (/ambulance|hearse/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Ambulance / Hearses' };
  if (/other vehicle/i.test(sub) || c === VC_OTHER) return { vehicleClass: VC_REMAINING, vehicleSub: '' };
  return { vehicleClass: VEHICLE_SUB_OPTIONS[c] ? c : '', vehicleSub: '' };
}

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
const gvwNum = (s: Partial<VehicleSteps>) => Number(String(s.gvw ?? '').replace(/,/g, '') || 0);

/** Passenger subs always; goods subs when GVW > 3000 kg. */
export function needsGujaratPermit(s: Partial<VehicleSteps>): boolean {
  if (s.vehicleClass !== VC_COMMERCIAL) return false;
  const sub = String(s.vehicleSub ?? '');
  if (PASSENGER_SUBS.includes(sub)) return true;
  return GOODS_SUBS.includes(sub) && gvwNum(s) > 3000;
}

/** CF expiry applies to any Commercial Vehicle. */
export function needsCfExpiry(s: Partial<VehicleSteps>): boolean {
  return s.vehicleClass === VC_COMMERCIAL;
}

/** National Permit expiry: goods subs with GVW 7500 kg and above. */
export function needsNationalPermit(s: Partial<VehicleSteps>): boolean {
  return s.vehicleClass === VC_COMMERCIAL && isGoodsSub(s.vehicleSub) && gvwNum(s) >= 7500;
}

// ---- Rate ----
export const RATE_TYPE_OPTIONS: Option[] = opts(['Torque (Full Policy)', 'Angel (Half Policy)']);
const RATE_TYPE_SUBS = [GCV_HEAVY, GCV_TRACTOR, PCV_TAXI];
/** Rate (Torque / Angel) applies only to LGV/MGV/HGV, Commercial Tractor and Taxi. */
export const showsRateType = (vehicleSub: any) => RATE_TYPE_SUBS.includes(String(vehicleSub ?? ''));

/** Combined string, e.g. 'Commercial Vehicle → LGV / MGV / HGV → MGV (GVW 9000 kg)'. */
export function buildVehicleType(s: Partial<VehicleSteps>): string {
  const parts: string[] = [];
  if (s.vehicleClass) parts.push(s.vehicleClass);
  if (s.vehicleClass && s.vehicleSub) {
    parts.push(s.vehicleSub);
    if (s.vehicleSub === GCV_HEAVY) {
      const gvw = String(s.gvw ?? '').trim();
      const cls = s.gvwClass || computeGvwClass(gvw);
      if (gvw && cls) parts.push(`${cls} (GVW ${gvw} kg)`);
    } else if (isGoodsSub(s.vehicleSub)) {
      const gvw = String(s.gvw ?? '').trim();
      if (gvw) parts[parts.length - 1] = `${s.vehicleSub} (GVW ${gvw} kg)`;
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
  if (/ambulance|hearse/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Ambulance / Hearses' };
  if (/other vehicle/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Other Vehicle' };
  if (/\bbus\b/i.test(v)) {
    const school = /school/i.test(v.replace(LEGACY_PCV_BUS, ''));
    return { vehicleClass: VC_COMMERCIAL, vehicleSub: school ? PCV_SCHOOL_BUS : PCV_BUS };
  }
  if (/taxi|maxi/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_TAXI };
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
  const s = deriveVehicleStepsRaw(fd);
  // Map legacy classes / subs onto the current options.
  const m = mapLegacyVehicle(s.vehicleClass, s.vehicleSub, String(fd?.vehicleType ?? ''));
  s.vehicleClass = m.vehicleClass;
  s.vehicleSub = m.vehicleSub;
  if (!isGoodsSub(s.vehicleSub)) s.gvw = '';
  s.gvwClass = s.vehicleSub === GCV_HEAVY ? computeGvwClass(s.gvw) : '';
  return s;
}

function deriveVehicleStepsRaw(fd: any): VehicleSteps {
  const d = fd || {};
  const v = String(d.vehicleType ?? '');
  const g = String(d.gvw ?? '').trim();
  const make = (vehicleClass: string, vehicleSub: string, gvw = ''): VehicleSteps => {
    const gv = isGoodsSub(vehicleSub) ? gvw : '';
    return { vehicleClass, vehicleSub, gvw: gv, gvwClass: vehicleSub === GCV_HEAVY ? computeGvwClass(gv) : '' };
  };
  const cls = String(d.vehicleClass ?? '');
  const sub = String(d.vehicleSub ?? '');

  // Current shape (and the previous 4-class shape, mapped by the wrapper)
  if (VEHICLE_SUB_OPTIONS[cls] || cls === VC_GCV || cls === VC_OTHER) {
    // Sub is mapped / validated by mapLegacyVehicle in the wrapper.
    return make(cls, sub, g);
  }

  // Previous 3-step shape
  if (cls === 'Commercial') {
    if (sub === 'GCV') {
      const t = String(d.gcvType ?? '');
      if (t === GCV_3W) return make(VC_GCV, GCV_3W, gvwFrom(v, g));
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
  if (v.includes(VC_REMAINING) || /MISC|Other/i.test(v)) return make(VC_REMAINING, '');
  if (v.includes('Commercial')) return make(VC_COMMERCIAL, '');
  return make('', '');
}

// ---- Payments ----
export const CREDIT_PAYMENT_MODES = ['credit', 'staff_salary', 'policy_api_ne_payment_levu', 'link_ready_rakhvi'];
export const CHEQUE_PAYMENT_MODES = ['customer_cheque', 'cheque_torque_ac'];
export const isCreditMode = (m: any) => CREDIT_PAYMENT_MODES.includes(String(m ?? '').toLowerCase());
export const isChequeMode = (m: any) => CHEQUE_PAYMENT_MODES.includes(String(m ?? '').toLowerCase());

/** Received / Baki box: credit-type modes and Cheque to Torque. */
export const showsReceivedBaki = (m: any) => isCreditMode(m) || String(m ?? '').toLowerCase() === 'cheque_torque_ac';

const toNum = (v: any) => {
  const n = Number(String(v ?? '').replace(/,/g, '').trim() || 0);
  return Number.isFinite(n) ? n : 0;
};
export const amountNumber = toNum;

/** Baki = max(0, Rs from Customer − Received). */
export function computeBaki(rsFromCustomer: any, receivedAmount: any): number {
  return Math.max(0, toNum(rsFromCustomer) - toNum(receivedAmount));
}

// ---- Documents ----
/** Document category for the cheque photo (optional). */
export const CHEQUE_PHOTO_CATEGORY = 'CHEQUE_PHOTO';
export const NCB_CONFIRMATION_CATEGORY = 'NCB_CONFIRMATION_SS';
export const INSPECTION_REPORT_CATEGORY = 'INSPECTION_REPORT';

export type PolicyDocSlot = { key: string; label: string; required: boolean };

export const POLICY_DOCUMENTS: PolicyDocSlot[] = [
  { key: 'RC_BOOK', label: 'RC Book', required: true },
  { key: 'QUOTATION', label: 'Quotation (If applicable)', required: false },
  { key: 'PREVIOUS_POLICY', label: 'PYP (If applicable)', required: false },
  { key: 'PAN_CARD', label: 'Pan Card (not compulsory)', required: false },
  { key: 'AADHAAR_CARD', label: 'Aadhaar Card', required: true },
  { key: 'VEHICLE_PHOTO', label: 'Vehicle Photos', required: true },
  { key: 'GST_CERTIFICATE', label: 'GST Certificate (If applicable)', required: false },
  { key: 'CONFIRMATION_SS', label: 'Confirmation SS', required: false },
  { key: INSPECTION_REPORT_CATEGORY, label: 'Inspection Report (If applicable)', required: false },
  { key: CHEQUE_PHOTO_CATEGORY, label: 'Cheque Photo (If applicable)', required: false },
  { key: 'OTHER_DOCUMENTS', label: 'Other documents (if any)', required: false },
];

export const NCB_CONFIRMATION_DOC: PolicyDocSlot = { key: NCB_CONFIRMATION_CATEGORY, label: 'NCB Confirmation SS', required: true };

/** Document slots for the current form: the 11 fixed slots plus NCB Confirmation SS when With NCB. */
export function documentSlotsFor(fd: any): PolicyDocSlot[] {
  const withNcb = showsNcb(fd?.policyType) && fd?.ncbStatus === NCB_WITH;
  return withNcb ? [...POLICY_DOCUMENTS, NCB_CONFIRMATION_DOC] : POLICY_DOCUMENTS;
}

/** Categories that go into the Company PDF. */
export const COMPANY_PDF_CATEGORIES = [
  'RC_BOOK',
  'QUOTATION',
  'PREVIOUS_POLICY',
  'PAN_CARD',
  'AADHAAR_CARD',
  'GST_CERTIFICATE',
  CHEQUE_PHOTO_CATEGORY,
  INSPECTION_REPORT_CATEGORY,
];

export interface RateOption { id: string; name: string }

/**
 * The Rate Calculator's own list: every active company + segment (one name, e.g. "ICICI 7501-11990 GVW NIL DEP")
 * that has an active rate. Whatever is added in Rate Calculator shows here by itself.
 */
export function rateCalculatorList(
  companies: { id: string; name: string; status?: number | string }[],
  relations: { companyId: string; status?: number | string }[],
): RateOption[] {
  const active = (x: { status?: number | string }) => x.status === undefined || Number(x.status) === 1;
  const withRate = new Set(relations.filter(active).map((r) => r.companyId));
  return companies
    .filter((c) => c?.id && c?.name && active(c) && (withRate.size === 0 || withRate.has(c.id)))
    .map((c) => ({ id: String(c.id), name: String(c.name).trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Every typed word must be in the name, in any order: "icici 7501" finds "ICICI 7501-11990 GVW". */
export function matchesSearch(name: string, search: string): boolean {
  const n = name.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((w) => n.includes(w));
}
