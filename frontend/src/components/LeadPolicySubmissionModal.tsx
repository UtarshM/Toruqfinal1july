import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  Linking,
  StatusBar,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import * as Print from 'expo-print';
import { decode } from 'base64-arraybuffer';
import { Colors, Spacing, FontSize, BorderRadius } from '../utils/theme';
import { api, BASE_URL } from '../utils/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { saveFileToDevice } from '../utils/fileSaver';
import DatePickerSelector from './DatePickerSelector';
import {
  POLICY_TYPE_OPTIONS as POLICY_TYPE_OPTION_LIST,
  POLICY_TYPE_NORMAL_FULL,
  DEFAULT_POLICY_TYPE,
  normalizePolicyType,
  policyTypeOptionsFor,
  showsNcb,
  showsInspection,
  NCB_WITH,
  NCB_WITHOUT,
  NCB_STATUS_OPTIONS,
  NCB_REASON_OPTIONS,
  normalizeNcbStatus,
  INSPECTION_NA,
  INSPECTION_STATUS_OPTIONS as INSPECTION_STATUS_OPTION_LIST,
  normalizeInspectionStatus,
  BODY_TYPE_OPTIONS,
  RATE_TYPE_OPTIONS,
  showsRateType,
  needsCfExpiry,
  needsNationalPermit,
  showsReceivedBaki,
  computeBaki,
  amountNumber,
  POLICY_DOCUMENTS,
  NCB_CONFIRMATION_CATEGORY,
  INSPECTION_REPORT_CATEGORY,
  documentSlotsFor,
  COMPANY_PDF_CATEGORIES,
  FUEL_TYPE_OPTIONS,
  VEHICLE_CLASS_OPTIONS,
  VEHICLE_SUB_OPTIONS,
  VC_PRIVATE,
  GCV_HEAVY,
  GVW_CLASS_RANGE,
  computeGvwClass,
  buildVehicleType,
  deriveVehicleSteps,
  needsGujaratPermit,
  isCreditMode,
  isChequeMode,
} from './policyFormOptions';

export function formatToDateMonthYear(dateVal: any): string {
  if (!dateVal) return '';
  const str = String(dateVal).trim();
  if (!str || str === 'N/A' || str === 'NA') return '';

  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${dd}/${mm}/${yyyy}`;
  }

  const ymdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymdMatch) {
    const yyyy = ymdMatch[1];
    const mm = ymdMatch[2].padStart(2, '0');
    const dd = ymdMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  return str;
}

export function getDefaultCreditPaymentMsg(customerName?: string, vehicleNo?: string, amount?: string, dueDate?: string) {
  const name = customerName?.trim() || 'Customer name';
  const veh = vehicleNo?.trim() ? ` ${vehicleNo.trim()}` : '';
  const amt = amount?.trim() || '48000';
  const date = dueDate?.trim() || '10-11-2025';

  return `${name}
આપની ગાડી${veh} ની વીમા પોલિસી આપ એ અમારી પાસે કરાવેલ છે.
જે ${amt} મા નક્કી કરેલ છે અને ${amt} પેમેન્ટ બાકી રાખેલ છે 

બાકી પેમેન્ટ તારીખ ${date} સુધી માં કરાવી આપવાનું નક્કી થયેલ છે.
પેમેન્ટ કરતી વખતે નક્કી થયેલ રકમથી કઈ પણ ઓછું નહીં કરવામાં આવે જેની ખાસ નોંધ લેશો.
સમયસર પેમેન્ટ કરી સહકાર આપશો એવી આપને વિનંતી છે.`;
}

export const DOCUMENT_CATEGORIES: Record<string, string> = {
  ...Object.fromEntries(POLICY_DOCUMENTS.map((d) => [d.key, d.label])),
  [NCB_CONFIRMATION_CATEGORY]: 'NCB Confirmation SS',
  // Older categories (still shown under "Older uploads")
  IMP_DATE_SS: 'IMP date Message Screenshot',
  AMOUNT_DUE_DATE_SS: 'Amount & Due Date Confirmation Screenshot',
  NO_JACK_COVER_SS: 'No Jack Cover Confirmation Screenshot',
  NO_TOWING_SS: 'No Towing Confirmation Screenshot',
  BODY_TYPE_SS: 'Body Type Mismatch Confirmation Screenshot',
  CHEQUE_SS: 'Customer Cheque Confirmation Screenshot',
};

/** Lead-derived customer defaults: name = first word of client name, surname = rest. */
function leadCustomerDefaults(lead: any) {
  const full = String(lead?.clientName || lead?.name || '').trim().replace(/\s+/g, ' ');
  const [first = '', ...rest] = full ? full.split(' ') : [];
  const cf = lead?.customFields || {};
  const city = lead?.city || lead?.customerCity || lead?.clientCity || cf.city || cf.customerCity || cf.City || lead?.address?.city || '';
  return { customerFirstName: first, customerSurname: rest.join(' '), customerCity: String(city || '') };
}

interface Props {
  visible: boolean;
  leadId: string;
  lead: any;
  onClose: () => void;
  onUpdated?: () => void;
}

// API host comes from the build config (staging builds talk to staging)
const LIVE_BASE_URL = BASE_URL;

export default function LeadPolicySubmissionModal({ visible, leadId, lead, onClose, onUpdated }: Props) {
  const { user } = useAuth();
  const roleUpper = (typeof (user?.role as any) === 'object' ? (user?.role as any)?.name : user?.role)?.toUpperCase() || '';
  const isManagerOrAdmin = roleUpper.includes('ADMIN') || roleUpper.includes('MANAGER');

  const [activeTab, setActiveTab] = useState<'form' | 'docs' | 'manager'>('form');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null);

  const [submission, setSubmission] = useState<any>(null);
  const [hpSelection, setHpSelection] = useState<string>('As per RC');
  const [formData, setFormData] = useState<any>({
    policyType: DEFAULT_POLICY_TYPE,
    vehicleType: `${VC_PRIVATE} → LMV`,
    vehicleClass: VC_PRIVATE,
    vehicleSub: 'LMV',
    gvw: '',
    gvwClass: '',
    vehicleDescription: '',
    fuelType: '',
    customerType: 'Existing',
    customerCategory: 'OPC-Our Premium Customer',
    regNo: lead?.vehicleNo || lead?.vehicle_number || '',
    rateCategoryId: '',
    rateCategoryName: '',
    rateCompanyId: '',
    rateCompanyName: '',
    netPremium: '',
    totalPremium: '',
    rate: '',
    rateConfirmationSS: 'YES',
    rsFromCustomer: '',
    description: '',
    otherWorks: '',
    paymentMode: 'cash',
    chequeDepositAmount: '',
    paymentNote: '',
    receivedAmount: '',
    bakiAmount: '',
    rateType: '',
    bodyType: '',
    ncb: 'with ncb',
    ncbStatus: NCB_WITH,
    ncbReason: '',
    expDate: lead?.expiryDate ? formatToDateMonthYear(lead.expiryDate) : '',
    mobileNo1: lead?.clientPhone || lead?.phone || '',
    mobileNo2: '',
    ...leadCustomerDefaults(lead),
    creditDueDate: '',
    creditAmount: '',
    staffSalaryUserId: '',
    staffSalaryUserName: '',
    otherPaymentDescription: '',
    ncbConfirmation: 'Yes',
    impDateMsgSS: 'Yes',
    hpDetails: 'As per RC',
    vehiclePhoto: 'n.a.',
    bodyTypeMatched: 'n.a.',
    googleFormSubmitted: 'YES',
    noJackCoverConfirmationSS: 'N.A.',
    idvBreakup: '',
    newName: '',
    dueDate: '',
    inspectionStatus: INSPECTION_NA,
    mparivahanRcStatus: '',
    amountDueDateMsgSS: '',
    creditPaymentMsg: '',
    // 7 Customer Confirmation Template fields
    cfExpiryDate: lead?.fitnessExpiry ? formatToDateMonthYear(lead.fitnessExpiry) : '',
    gujaratPermitExpiryDate: '',
    nationalPermitExpiryDate: '',
    gujaratPermitExpiry: '',
    nationalPermitExpiry: '',
    pucExpiryDate: '',
    pypCompany: lead?.previousPolicyCompany || '',
    bodyTypeRc: '',
    bodyTypeActual: '',
    bankName: '',
    chequeDepositDate: '',
    depositAmount: '10,000',
    discountRs: '',
    totalReturnAmount: '',
    dueAmount: '',
    insCompany: lead?.provider || '',
  });

  // Manager action states
  const [revertReason, setRevertReason] = useState('');
  const [showRevertModal, setShowRevertModal] = useState(false);
  const [policyNoInput, setPolicyNoInput] = useState('');
  const [providerInput, setProviderInput] = useState('Go Digit General Insurance');
  const [premiumInput, setPremiumInput] = useState('');
  const [issuingPolicy, setIssuingPolicy] = useState(false);

  useEffect(() => {
    if (visible && leadId) {
      loadSubmission();
    }
  }, [visible, leadId]);

  const applySubmissionData = (submissionData: any) => {
    if (!submissionData) return;
    setSubmission(submissionData);
    if (submissionData.formData) {
      const loadedHp = submissionData.formData.hpDetails || '';
      const hpType = (!loadedHp || loadedHp.toLowerCase() === 'as per rc')
        ? 'As per RC'
        : (loadedHp.toUpperCase() === 'NO HP' || loadedHp.toLowerCase() === 'no hp' ? 'NO HP' : 'Other');
      setHpSelection(hpType);
      const fd = submissionData.formData;
      const steps = deriveVehicleSteps(fd);
      const leadCust = leadCustomerDefaults(lead);
      const creditDueDate = formatToDateMonthYear(fd.creditDueDate || fd.dueDate) || '';
      const creditAmount = String(fd.creditAmount || fd.dueAmount || '');
      const gujPermit = fd.gujaratPermitExpiry || fd.gujaratPermitExpiryDate || '';
      const policyType = normalizePolicyType(fd.policyType) || DEFAULT_POLICY_TYPE;
      const ncbStatus = showsNcb(policyType) ? (normalizeNcbStatus(fd) || NCB_WITH) : '';
      // Older credit entries had only creditAmount: derive Received so Baki stays the same.
      let receivedAmount = String(fd.receivedAmount ?? '');
      if (!receivedAmount && showsReceivedBaki(fd.paymentMode) && amountNumber(creditAmount) > 0 && amountNumber(fd.rsFromCustomer) > 0) {
        receivedAmount = String(Math.max(0, amountNumber(fd.rsFromCustomer) - amountNumber(creditAmount)));
      }
      const natPermit = fd.nationalPermitExpiry || fd.nationalPermitExpiryDate || '';
      setFormData((prev: any) => ({
        ...prev,
        ...fd,
        ...steps,
        policyType,
        ncbStatus,
        ncb: ncbStatus ? ncbStatus.toLowerCase() : '',
        ncbReason: ncbStatus === NCB_WITHOUT ? (fd.ncbReason || '') : '',
        rateType: showsRateType(steps.vehicleSub) ? (fd.rateType || '') : '',
        bodyType: fd.bodyType || '',
        receivedAmount,
        paymentNote: fd.paymentNote || '',
        fuelType: fd.fuelType || '',
        vehicleType: buildVehicleType(steps),
        customerFirstName: fd.customerFirstName || leadCust.customerFirstName,
        customerSurname: fd.customerSurname || leadCust.customerSurname,
        customerCity: fd.customerCity || leadCust.customerCity,
        creditDueDate,
        creditAmount,
        dueDate: creditDueDate,
        dueAmount: creditAmount,
        otherPaymentDescription: fd.otherPaymentDescription || (fd.paymentMode === 'other' ? fd.paymentNote || '' : ''),
        gujaratPermitExpiry: gujPermit,
        nationalPermitExpiry: natPermit,
        hpDetails: loadedHp || 'As per RC',
        inspectionStatus: normalizeInspectionStatus(fd.inspectionStatus),
        regNo: submissionData.formData.regNo || lead?.vehicleNo || lead?.vehicle_number || '',
        mobileNo1: submissionData.formData.mobileNo1 || lead?.clientPhone || lead?.phone || '',
        expDate: formatToDateMonthYear(submissionData.formData.expDate || lead?.expiryDate),
        creditPaymentMsg: submissionData.formData.creditPaymentMsg || '',
        cfExpiryDate: submissionData.formData.cfExpiryDate || (lead?.fitnessExpiry ? formatToDateMonthYear(lead.fitnessExpiry) : ''),
        gujaratPermitExpiryDate: gujPermit,
        nationalPermitExpiryDate: natPermit,
        pucExpiryDate: submissionData.formData.pucExpiryDate || '',
        pypCompany: submissionData.formData.pypCompany || lead?.previousPolicyCompany || '',
        bodyTypeRc: submissionData.formData.bodyTypeRc || '',
        bodyTypeActual: submissionData.formData.bodyTypeActual || '',
        bankName: submissionData.formData.bankName || '',
        gcvType: undefined,
        chequeDepositDate: submissionData.formData.chequeDepositDate || '',
        depositAmount: submissionData.formData.depositAmount || '10,000',
        discountRs: submissionData.formData.discountRs || '',
        totalReturnAmount: submissionData.formData.totalReturnAmount || '',
        insCompany: submissionData.formData.insCompany || lead?.provider || '',
      }));
    }
  };

  const loadSubmission = async () => {
    // 0ms Instant Open: hydrate immediately from passed lead prop if available, never block UI on network
    const preloaded = (lead?.customFields as any)?.policySubmission;
    if (preloaded) {
      applySubmissionData(preloaded);
    }
    setLoading(false);

    if (!leadId || String(leadId).startsWith('temp-')) {
      return;
    }

    try {
      const withTimeout = <T,>(promise: Promise<T>, ms = 6000): Promise<T | null> =>
        Promise.race([
          promise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
        ]);

      // Fetch API and Supabase in parallel (whichever has saved submission) with 6s cap
      const [supaRes, apiRes] = await Promise.allSettled([
        withTimeout(
          Promise.resolve(
            supabase
              .from('leads')
              .select('customFields')
              .eq('id', leadId)
              .single()
          )
        ),
        withTimeout(api.get(`/leads/${leadId}/policy-submission`)),
      ]);

      let submissionData: any = null;
      if (supaRes.status === 'fulfilled' && supaRes.value && !(supaRes.value as any).error) {
        const cf = (supaRes.value as any).data?.customFields;
        if (cf && typeof cf === 'object' && cf.policySubmission) {
          submissionData = cf.policySubmission;
        }
      }
      if (!submissionData && apiRes.status === 'fulfilled' && (apiRes.value as any)?.submission) {
        submissionData = (apiRes.value as any).submission;
      }

      if (submissionData) {
        applySubmissionData(submissionData);
      }
    } catch (e: any) {
      console.warn('Background policy submission sync note:', e);
    }
  };

  // Keys mirrored to legacy keys so older readers (admin, PDFs, reports) keep working.
  const PERMIT_KEY_MIRROR: Record<string, string> = {
    gujaratPermitExpiry: 'gujaratPermitExpiryDate',
    gujaratPermitExpiryDate: 'gujaratPermitExpiry',
    nationalPermitExpiry: 'nationalPermitExpiryDate',
    nationalPermitExpiryDate: 'nationalPermitExpiry',
    creditDueDate: 'dueDate',
    creditAmount: 'dueAmount',
  };

  const handleFieldChange = (key: string, val: string) => {
    const mirror = PERMIT_KEY_MIRROR[key];
    setFormData((prev: any) => ({ ...prev, [key]: val, ...(mirror ? { [mirror]: val } : {}) }));
  };

  const staffName = user?.full_name || user?.name || (user as any)?.fullName || '';

  // Staff's Salary: the employee is always the logged-in salesperson.
  useEffect(() => {
    if (formData.paymentMode !== 'staff_salary' || !user?.id) return;
    if (formData.staffSalaryUserId === user.id && formData.staffSalaryUserName === staffName) return;
    setFormData((prev: any) => ({ ...prev, staffSalaryUserId: user.id, staffSalaryUserName: staffName }));
  }, [formData.paymentMode, formData.staffSalaryUserId, formData.staffSalaryUserName, user?.id, staffName]);

  // Baki = Rs from Customer − Received; creditAmount mirrors Baki (server uses it for approval / upaad).
  const bakiVisible = showsReceivedBaki(formData.paymentMode);
  const bakiValue = bakiVisible ? String(computeBaki(formData.rsFromCustomer, formData.receivedAmount)) : '';
  const receivedTooHigh = bakiVisible && amountNumber(formData.receivedAmount) > amountNumber(formData.rsFromCustomer);
  useEffect(() => {
    if (!bakiVisible) return;
    if (formData.bakiAmount === bakiValue && formData.creditAmount === bakiValue && formData.dueAmount === bakiValue) return;
    setFormData((prev: any) => ({ ...prev, bakiAmount: bakiValue, creditAmount: bakiValue, dueAmount: bakiValue }));
  }, [bakiVisible, bakiValue, formData.bakiAmount, formData.creditAmount, formData.dueAmount]);

  const ncbVisible = showsNcb(formData.policyType);
  const inspectionVisible = showsInspection(formData.policyType);

  // NCB is hidden + cleared for Third Party types.
  const handlePolicyTypeChange = (val: string) => {
    setFormData((prev: any) => {
      const next: any = { ...prev, policyType: val };
      if (!showsNcb(val)) {
        next.ncbStatus = '';
        next.ncb = '';
        next.ncbReason = '';
      } else if (!prev.ncbStatus) {
        next.ncbStatus = NCB_WITH;
        next.ncb = NCB_WITH.toLowerCase();
      }
      return next;
    });
  };

  const handleNcbStatusChange = (val: string) => {
    setFormData((prev: any) => ({
      ...prev,
      ncbStatus: val,
      ncb: val.toLowerCase(),
      ncbConfirmation: val === NCB_WITH ? 'Yes' : 'No',
      ncbReason: val === NCB_WITH ? '' : prev.ncbReason || '',
    }));
  };

  // Dependent vehicle category: changing the class clears sub + GVW; vehicleType string kept in sync.
  const handleVehicleStepChange = (key: 'vehicleClass' | 'vehicleSub' | 'gvw', val: string) => {
    setFormData((prev: any) => {
      const next: any = { ...prev, [key]: val };
      if (key === 'vehicleClass' || key === 'vehicleSub') {
        if (key === 'vehicleClass') next.vehicleSub = '';
        next.gvw = '';
        next.gvwClass = '';
      } else {
        next.gvwClass = computeGvwClass(val);
      }
      if (!showsRateType(next.vehicleSub)) next.rateType = '';
      next.vehicleType = buildVehicleType(next);
      return next;
    });
  };

  // ---- Commercials, Rate Calculator style: Segment → Company → Net → Total → Approved Rate ----
  // Percentage / profit are never read or shown here; the server calculates the rate.
  const [rateCategories, setRateCategories] = useState<{ id: string; name: string }[]>([]);
  const [rateCompanies, setRateCompanies] = useState<{ id: string; name: string }[]>([]);
  const [rateRelationships, setRateRelationships] = useState<{ companyId: string; categoryId: string; companyName: string }[]>([]);
  const [quoteStatus, setQuoteStatus] = useState<'idle' | 'loading' | 'found' | 'notfound' | 'error'>('idle');
  const [quoteRemarks, setQuoteRemarks] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const list = (r: any): any[] => {
      const d = r?.data ?? r;
      if (Array.isArray(d)) return d;
      return Array.isArray(d?.companies) ? d.companies : [];
    };
    const isActive = (x: any) => x?.status === 1 || x?.status === undefined;
    Promise.allSettled([api.get('/rates/categories'), api.get('/rates/companies'), api.get('/rates/relationships')]).then(([cat, comp, rel]) => {
      if (!alive) return;
      if (cat.status === 'fulfilled') {
        setRateCategories(
          list(cat.value)
            .filter((c: any) => c?.id && c?.name && isActive(c))
            .map((c: any) => ({ id: String(c.id), name: String(c.name) }))
        );
      }
      if (comp.status === 'fulfilled') {
        setRateCompanies(
          list(comp.value)
            .filter((c: any) => c?.id && c?.name && isActive(c))
            .map((c: any) => ({ id: String(c.id), name: String(c.name) }))
        );
      }
      if (rel.status === 'fulfilled') {
        setRateRelationships(
          list(rel.value)
            .filter((r: any) => r?.status === 1 || r?.status === undefined)
            .map((r: any) => ({
              companyId: String(r.companyId || r.company?.id || ''),
              categoryId: String(r.categoryId || r.category?.id || ''),
              companyName: String(r.companyName || r.company?.name || ''),
            }))
            .filter((r) => r.companyId)
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const segmentOptions = (() => {
    const o = rateCategories.map((c) => ({ label: c.name, value: c.id }));
    if (formData.rateCategoryId && !o.some((x) => x.value === formData.rateCategoryId)) {
      o.push({ label: formData.rateCategoryName || formData.rateCategoryId, value: formData.rateCategoryId });
    }
    return o;
  })();

  // Companies with an active relationship for the chosen segment.
  const companyOptions = (() => {
    const map = new Map<string, string>();
    if (formData.rateCategoryId) {
      rateRelationships
        .filter((r) => r.categoryId === formData.rateCategoryId)
        .forEach((r) => {
          const name = rateCompanies.find((c) => c.id === r.companyId)?.name || r.companyName;
          if (name) map.set(r.companyId, name);
        });
    }
    if (formData.rateCompanyId && !map.has(formData.rateCompanyId)) {
      map.set(formData.rateCompanyId, formData.rateCompanyName || formData.rateCompanyId);
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ label, value }))
      .sort((a, b) => a.label.localeCompare(b.label));
  })();

  const handleSegmentChange = (id: string) => {
    const name = segmentOptions.find((o) => o.value === id)?.label || '';
    setFormData((prev: any) => {
      if (prev.rateCategoryId === id) return prev;
      return { ...prev, rateCategoryId: id, rateCategoryName: name, rateCompanyId: '', rateCompanyName: '', rate: '' };
    });
  };

  const handleRateCompanyChange = (id: string) => {
    const name = companyOptions.find((o) => o.value === id)?.label || '';
    setFormData((prev: any) => ({ ...prev, rateCompanyId: id, rateCompanyName: name, insCompany: name }));
  };

  // Approved Rate from the server (debounced). Rs from Customer defaults to the rate when empty.
  const quoteCompanyId = String(formData.rateCompanyId || '');
  const quoteCategoryId = String(formData.rateCategoryId || '');
  const quoteNet = amountNumber(formData.netPremium);
  const quoteTotal = amountNumber(formData.totalPremium);
  useEffect(() => {
    if (!quoteCompanyId || !(quoteNet > 0) || !(quoteTotal > 0)) {
      setQuoteStatus('idle');
      setQuoteRemarks('');
      return;
    }
    let alive = true;
    setQuoteStatus('loading');
    const t = setTimeout(async () => {
      try {
        const res: any = await api.post('/rates/quote', {
          companyId: quoteCompanyId,
          ...(quoteCategoryId ? { categoryId: quoteCategoryId } : {}),
          netPremium: quoteNet,
          totalPremium: quoteTotal,
        });
        if (!alive) return;
        if (res?.found && res.rate !== null && res.rate !== undefined) {
          const rate = String(res.rate);
          setQuoteStatus('found');
          setQuoteRemarks(String(res.remarks || ''));
          setFormData((prev: any) => ({
            ...prev,
            rate,
            rsFromCustomer: String(prev.rsFromCustomer ?? '').trim() ? prev.rsFromCustomer : rate,
          }));
        } else {
          setQuoteStatus(res?.found ? 'idle' : 'notfound');
          setQuoteRemarks('');
          if (!res?.found) setFormData((prev: any) => ({ ...prev, rate: '' }));
        }
      } catch {
        if (alive) setQuoteStatus('error');
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [quoteCompanyId, quoteCategoryId, quoteNet, quoteTotal]);

  const paymentModeLabel = (mode: string) =>
    (PAYMENT_MODE_OPTIONS.find((o) => o.value === mode)?.label || mode || '').replace(/^\d+\.\s*/, '');

  // One combined customer confirmation message; every field appears once.
  const buildCombinedMessage = (): string => {
    const fullName =
      [formData.customerFirstName, formData.customerSurname].map((x: any) => String(x || '').trim()).filter(Boolean).join(' ') ||
      lead?.clientName || lead?.name || 'Customer';
    const lines: string[] = [];
    const add = (label: string, val: any) => {
      const v = String(val ?? '').trim();
      if (v) lines.push(`${label}: ${v}`);
    };
    lines.push(`Dear ${fullName},`);
    lines.push('Please confirm the details of your vehicle insurance policy:');
    lines.push('');
    add('Customer Name', fullName);
    add('City', formData.customerCity);
    add('Vehicle No', formData.regNo || lead?.vehicleNo || lead?.vehicle_number);
    add('Vehicle Category', formData.vehicleType || buildVehicleType(formData));
    add('Vehicle Description', formData.vehicleDescription);
    if (showsRateType(formData.vehicleSub)) add('Rate', formData.rateType);
    add('Body Type', formData.bodyType);
    add('Fuel Type', formData.fuelType);
    add('Policy Type', formData.policyType);
    if (showsNcb(formData.policyType) && formData.ncbStatus) {
      add('NCB', formData.ncbStatus === NCB_WITHOUT && formData.ncbReason ? `${formData.ncbStatus} (${formData.ncbReason})` : formData.ncbStatus);
    }
    if (showsInspection(formData.policyType)) add('Inspection', formData.inspectionStatus);
    add('Segment', formData.rateCategoryName);
    add('Insurance Company', formData.rateCompanyName || formData.insCompany || lead?.provider);
    add('Policy Expiry Date', formatToDateMonthYear(formData.expDate));
    if (needsCfExpiry(formData)) add('CF Expiry Date', formData.cfExpiryDate);
    if (needsGujaratPermit(formData)) add('Gujarat Permit Expiry Date', formData.gujaratPermitExpiry || formData.gujaratPermitExpiryDate);
    if (needsNationalPermit(formData)) add('National Permit Expiry Date', formData.nationalPermitExpiry || formData.nationalPermitExpiryDate);
    add('PUC Expiry Date', formData.pucExpiryDate);
    add('Net Premium', formData.netPremium ? `₹${formData.netPremium}` : '');
    add('Total Premium (with GST)', formData.totalPremium ? `₹${formData.totalPremium}` : '');
    add('Approved Rate', formData.rate ? `₹${formData.rate}` : '');
    add('Total Amount', formData.rsFromCustomer ? `₹${formData.rsFromCustomer}` : '');
    add('Payment Mode', paymentModeLabel(formData.paymentMode));
    if (showsReceivedBaki(formData.paymentMode)) {
      add('Received', formData.receivedAmount ? `₹${formData.receivedAmount}` : '');
      const baki = computeBaki(formData.rsFromCustomer, formData.receivedAmount);
      if (baki > 0) {
        add('Baki', `₹${baki}`);
        add('Due Date', formData.creditDueDate);
      }
    }
    if (formData.paymentMode === 'other') add('Payment Description', formData.otherPaymentDescription);
    lines.push('');
    lines.push('Kindly reply "Yes" to confirm. Thank you.');
    return lines.join('\n');
  };

  const handleSendWhatsApp = () => {
    const msg = buildCombinedMessage();
    const phone = (formData.mobileNo1 || lead?.clientPhone || lead?.phone || '').replace(/\D/g, '');
    const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    Linking.openURL(url);
  };

  const getSubmitValidationErrors = (): string[] => {
    const errs: string[] = [];
    if (formData.vehicleSub === GCV_HEAVY && !String(formData.gvw || '').trim()) errs.push('GVW (kg) for LGV / MGV / HGV');
    if (showsReceivedBaki(formData.paymentMode)) {
      if (amountNumber(formData.receivedAmount) > amountNumber(formData.rsFromCustomer)) errs.push("Received can't be more than Rs from Customer");
      if (computeBaki(formData.rsFromCustomer, formData.receivedAmount) > 0 && !String(formData.creditDueDate || '').trim()) {
        errs.push('Due Date for the Baki amount');
      }
    }
    if (showsNcb(formData.policyType) && formData.ncbStatus === NCB_WITHOUT && !String(formData.ncbReason || '').trim()) {
      errs.push('NCB reason (Without NCB)');
    }
    const docs = submission?.documents || [];
    documentSlotsFor(formData)
      .filter((slot) => slot.required && !docs.some((d: any) => d.category === slot.key))
      .forEach((slot) => errs.push(`${slot.label} (upload in Documents)`));
    return errs;
  };

  const handleSaveDraft = async (silent = false) => {
    setSaving(true);
    try {
      // Persist directly to Supabase DB
      try {
        const { data: dbLead } = await supabase
          .from('leads')
          .select('customFields')
          .eq('id', leadId)
          .single();

        const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
        const prevSub = cf.policySubmission || { status: 'Draft', documents: [] };
        const updatedSubmission = {
          ...prevSub,
          formData: {
            ...(prevSub.formData || {}),
            ...formData
          },
          updatedAt: new Date().toISOString()
        };

        await supabase
          .from('leads')
          .update({
            customFields: {
              ...cf,
              policySubmission: updatedSubmission
            }
          })
          .eq('id', leadId);
      } catch {}

      try {
        await api.post(`/leads/${leadId}/policy-submission`, { formData });
      } catch {}

      if (!silent) Alert.alert('Saved', 'Policy details draft saved successfully.');
      if (onUpdated) onUpdated();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handlePickDocument = async (categoryKey: string) => {
    try {
      Alert.alert(
        'Upload Document',
        'Choose upload source:',
        [
          {
            text: 'Choose Image / Photo',
            onPress: async () => {
              const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                quality: 0.8,
              });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                await uploadFile(asset.uri, asset.fileName || `${categoryKey}.jpg`, 'image/jpeg', categoryKey);
              }
            }
          },
          {
            text: 'Choose PDF / Document',
            onPress: async () => {
              const res = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*'],
                copyToCacheDirectory: true,
              });
              if (!res.canceled && res.assets[0]) {
                const asset = res.assets[0];
                await uploadFile(asset.uri, asset.name, asset.mimeType || 'application/pdf', categoryKey);
              }
            }
          },
          { text: 'Cancel', style: 'cancel' }
        ]
      );
    } catch (err: any) {
      Alert.alert('Upload Error', err.message || 'Could not pick document');
    }
  };

  const handleDeleteDoc = async (docId: string, category: string) => {
    Alert.alert(
      'Remove Document',
      'Are you sure you want to remove this document?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              // 1. Local update
              setSubmission((prev: any) => {
                const currentDocs = prev?.documents || [];
                const updatedDocs = currentDocs.filter((d: any) => d.id !== docId);
                return {
                  ...prev,
                  documents: updatedDocs,
                  compiledPdfUrl: null,
                  companyPdfUrl: null,
                  updatedAt: new Date().toISOString()
                };
              });

              // 2. Direct Supabase DB update
              const { data: dbLead } = await supabase
                .from('leads')
                .select('customFields')
                .eq('id', leadId)
                .single();

              const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
              const prevSub = cf.policySubmission || {};
              const existingDocs = prevSub.documents || [];
              const updatedDocs = existingDocs.filter((d: any) => d.id !== docId);

              await supabase
                .from('leads')
                .update({
                  customFields: {
                    ...cf,
                    policySubmission: {
                      ...prevSub,
                      documents: updatedDocs,
                      compiledPdfUrl: null,
                      companyPdfUrl: null,
                      updatedAt: new Date().toISOString()
                    }
                  }
                })
                .eq('id', leadId);

              // 3. Call backend delete endpoint
              await api.delete(`/leads/${leadId}/policy-submission/upload?docId=${docId}&category=${category}`);

              Alert.alert('Deleted', 'Document removed.');
              if (onUpdated) onUpdated();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Could not delete document');
            }
          }
        }
      ]
    );
  };

  const uploadFile = async (uri: string, name: string, type: string, category: string) => {
    setUploadingCategory(category);
    try {
      const cleanExt = (name.split('.').pop() || (type.includes('pdf') ? 'pdf' : 'jpg')).toLowerCase();
      const safeName = name || `${category.toLowerCase()}.${cleanExt}`;
      const savedFileName = `${category.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${cleanExt}`;
      const storagePath = `lead-documents/${leadId}/${savedFileName}`;
      const mimeType = type || (cleanExt === 'pdf' ? 'application/pdf' : 'image/jpeg');

      let uploadedPublicUrl: string | null = null;

      // Strategy 1: Direct Supabase Storage Upload (Fastest & Most Reliable on Mobile)
      try {
        let fileBytes: ArrayBuffer | null = null;

        if (Platform.OS !== 'web') {
          const base64Data = await FileSystem.readAsStringAsync(uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          fileBytes = decode(base64Data);
        } else {
          const fetchRes = await fetch(uri);
          fileBytes = await fetchRes.arrayBuffer();
        }

        if (fileBytes) {
          const { data: uploadData, error: storageError } = await supabase.storage
            .from('documents')
            .upload(storagePath, fileBytes, {
              contentType: mimeType,
              upsert: true,
            });

          if (!storageError && uploadData) {
            const { data: { publicUrl } } = supabase.storage
              .from('documents')
              .getPublicUrl(storagePath);
            uploadedPublicUrl = publicUrl;
          } else {
            console.warn('[direct storage upload failed, falling back]', storageError);
          }
        }
      } catch (directErr) {
        console.warn('[direct upload catch, falling back to server]', directErr);
      }

      // If Direct Upload succeeded, record document via Supabase DB and backend endpoint
      if (uploadedPublicUrl) {
        const docEntry = {
          id: `doc_${Date.now()}`,
          category,
          categoryLabel: DOCUMENT_CATEGORIES[category] || category,
          fileName: safeName,
          savedFileName,
          filePath: uploadedPublicUrl,
          storagePath,
          fileType: mimeType,
          uploadedAt: new Date().toISOString()
        };

        const currentDocs = submission?.documents || [];
        const otherDocs = currentDocs.filter((d: any) => d.category !== category);
        const categoryDocs = currentDocs.filter((d: any) => d.category === category);
        if (categoryDocs.length >= 15) {
          Alert.alert('Limit Reached', 'You cannot upload more than 15 documents for this category.');
          setUploadingCategory(null);
          return;
        }

        const updatedDocs = [...otherDocs, ...categoryDocs, docEntry];

        // 1. Immediately update local UI state
        setSubmission((prev: any) => {
          return {
            ...prev,
            documents: updatedDocs,
            compiledPdfUrl: null,
            companyPdfUrl: null,
            updatedAt: new Date().toISOString()
          };
        });

        // 2. Persist directly to Supabase DB 'leads' table (INSTANT & 100% PERMANENT)
        try {
          const { data: dbLead } = await supabase
            .from('leads')
            .select('customFields')
            .eq('id', leadId)
            .single();

          const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
          const prevSub = cf.policySubmission || { status: 'Draft', formData: {}, documents: [] };
          const existingDocs = prevSub.documents || [];
          const otherDocsDb = existingDocs.filter((d: any) => d.category !== category);
          const categoryDocsDb = existingDocs.filter((d: any) => d.category === category);
          const updatedDocsDb = [...otherDocsDb, ...categoryDocsDb, docEntry];

          const updatedSubmission = {
            ...prevSub,
            documents: updatedDocsDb,
            compiledPdfUrl: null,
            companyPdfUrl: null,
            updatedAt: new Date().toISOString()
          };

          await supabase
            .from('leads')
            .update({
              customFields: {
                ...cf,
                policySubmission: updatedSubmission
              }
            })
            .eq('id', leadId);
        } catch (dbErr) {
          console.warn('[Direct Supabase leads document save error]', dbErr);
        }

        // 3. Sync with backend API
        try {
          await api.post(`/leads/${leadId}/policy-submission`, {
            document: docEntry
          });
        } catch {}

        Alert.alert('Upload Successful! ✓', `${DOCUMENT_CATEGORIES[category] || category} uploaded.`);
        if (onUpdated) onUpdated();
        setUploadingCategory(null);
        return;
      }

      // Strategy 2: Server-side Multipart Upload Fallback
      const uploadUrl = `${LIVE_BASE_URL}/api/v1/leads/${leadId}/policy-submission/upload?category=${encodeURIComponent(category)}`;
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (Platform.OS !== 'web') {
        const uploadRes = await FileSystem.uploadAsync(uploadUrl, uri, {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'file',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json',
            'x-document-category': category,
          },
          parameters: { category },
        });

        if (uploadRes.status >= 200 && uploadRes.status < 300) {
          Alert.alert('Upload Successful! ✓', `${DOCUMENT_CATEGORIES[category] || category} uploaded.`);
          loadSubmission();
          if (onUpdated) onUpdated();
          return;
        }

        let errObj: any = {};
        try { errObj = JSON.parse(uploadRes.body); } catch {}
        throw new Error(errObj.error || errObj.details || `Server upload returned ${uploadRes.status}`);
      } else {
        const formDataUpload = new FormData();
        formDataUpload.append('file', { uri, name: safeName, type: mimeType } as any);
        formDataUpload.append('category', category);

        const res = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json',
          },
          body: formDataUpload,
        });

        const resData = await res.json();
        if (!res.ok) throw new Error(resData.error || resData.details || 'Upload failed');

        Alert.alert('Upload Successful! ✓', `${DOCUMENT_CATEGORIES[category] || category} uploaded.`);
        loadSubmission();
        if (onUpdated) onUpdated();
      }
    } catch (err: any) {
      console.error('[upload error]', err);
      Alert.alert('Upload Error', err.message || 'Could not upload document');
    } finally {
      setUploadingCategory(null);
    }
  };

  /** Build a PDF on the device from the given documents and upload it; returns its public URL (native only). */
  const buildAndUploadLocalPdf = async (docsIn: any[], title: string, filePrefix: string): Promise<string | null> => {
    if (Platform.OS === 'web' || docsIn.length === 0) return null;
    const clientName = lead?.clientName || lead?.name || 'Customer';
    const regNumber = formData?.regNo || lead?.vehicleNo || lead?.vehicle_number || 'N/A';
    const phoneNum = formData?.mobileNo1 || lead?.clientPhone || lead?.phone || 'N/A';

        // Prepare inlined HTML pages for all documents
        const docPagesHtml = await Promise.all(
          docsIn.map(async (doc: any, i: number) => {
            let imgSrc = doc.filePath;
            const isPdf = (doc.filePath && typeof doc.filePath === 'string' && doc.filePath.toLowerCase().endsWith('.pdf')) || doc.fileType === 'application/pdf';

            if (isPdf) {
              return `
                <div class="page-break">
                  <div class="doc-banner">
                    <span>Document ${i + 1} of ${docsIn.length}: ${doc.categoryLabel || DOCUMENT_CATEGORIES[doc.category] || doc.category}</span>
                  </div>
                  <div class="doc-container" style="padding: 40px 20px;">
                    <p style="font-size: 16px; font-weight: bold; color: #0f172a;">Attached PDF Document: ${doc.fileName}</p>
                    <p style="font-size: 12px; color: #64748b; margin-top: 8px;">Direct Link: <a href="${doc.filePath}" target="_blank" style="color: #0284c7;">${doc.filePath}</a></p>
                  </div>
                </div>
              `;
            }

            // If image, download to cache and convert to base64 for 100% guaranteed offline rendering
            try {
              if (Platform.OS !== 'web' && doc.filePath && doc.filePath.startsWith('http')) {
                const localTmp = `${FileSystem.cacheDirectory}compile_doc_${i}_${Date.now()}.jpg`;
                const downloadRes = await FileSystem.downloadAsync(doc.filePath, localTmp);
                if (downloadRes?.uri) {
                  const b64 = await FileSystem.readAsStringAsync(downloadRes.uri, {
                    encoding: FileSystem.EncodingType.Base64,
                  });
                  imgSrc = `data:image/jpeg;base64,${b64}`;
                }
              }
            } catch (e) {
              console.warn('[Doc base64 inline fallback]', e);
            }

            return `
              <div class="page-break">
                <div class="doc-banner">
                  <span>Document ${i + 1} of ${docsIn.length}: ${doc.categoryLabel || DOCUMENT_CATEGORIES[doc.category] || doc.category}</span>
                </div>
                <div class="doc-container">
                  <img class="doc-img" src="${imgSrc}" />
                </div>
              </div>
            `;
          })
        );

        const htmlContent = `
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8">
              <style>
                * { box-sizing: border-box; margin: 0; padding: 0; }
                body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; padding: 24px; background: #ffffff; }
                .brand-card { background: #0f172a; color: #ffffff; padding: 20px; border-radius: 10px; margin-bottom: 20px; }
                .brand-title { font-size: 20px; font-weight: 800; letter-spacing: 0.5px; }
                .brand-sub { font-size: 12px; color: #94a3b8; margin-top: 4px; }
                .section-header { font-size: 15px; font-weight: 800; color: #0f172a; border-bottom: 2px solid #0284c7; padding-bottom: 4px; margin: 16px 0 10px 0; text-transform: uppercase; }
                .grid { display: flex; flex-wrap: wrap; margin: -4px; }
                .col { width: 50%; padding: 4px; }
                .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; }
                .lbl { font-size: 9px; color: #64748b; font-weight: 700; text-transform: uppercase; }
                .val { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px; }
                .page-break { page-break-before: always; padding-top: 16px; }
                .doc-banner { background: #0284c7; color: #ffffff; padding: 10px 14px; border-radius: 6px; font-size: 14px; font-weight: 800; margin-bottom: 12px; }
                .doc-container { text-align: center; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #fafafa; }
                .doc-img { max-width: 100%; max-height: 750px; object-fit: contain; border-radius: 6px; }
              </style>
            </head>
            <body>
              <div class="brand-card">
                <div class="brand-title">TORQUE AUTO ADVISOR</div>
                <div class="brand-sub">${title}</div>
                <div style="margin-top: 8px; font-size: 11px; color: #38bdf8;">Client: ${clientName} | Vehicle: ${regNumber} | Date: ${new Date().toLocaleDateString('en-IN')}</div>
              </div>

              <div class="section-header">1. Policy Particulars</div>
              <div class="grid">
                <div class="col"><div class="box"><div class="lbl">Vehicle Registration No</div><div class="val">${regNumber}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Client Mobile Number</div><div class="val">${phoneNum}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Policy Type</div><div class="val">${formData?.policyType || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Vehicle Category</div><div class="val">${formData?.vehicleType || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Body Type</div><div class="val">${formData?.bodyType || 'N/A'}</div></div></div>
                ${showsRateType(formData?.vehicleSub) ? `
                <div class="col"><div class="box"><div class="lbl">Rate</div><div class="val">${formData?.rateType || 'N/A'}</div></div></div>` : ''}
                ${showsNcb(formData?.policyType) ? `
                <div class="col"><div class="box"><div class="lbl">NCB</div><div class="val">${formData?.ncbStatus || 'N/A'}${formData?.ncbStatus === NCB_WITHOUT && formData?.ncbReason ? ` (${formData.ncbReason})` : ''}</div></div></div>` : ''}
                ${showsInspection(formData?.policyType) ? `
                <div class="col"><div class="box"><div class="lbl">Inspection</div><div class="val">${formData?.inspectionStatus || 'N/A'}</div></div></div>` : ''}
                <div class="col"><div class="box"><div class="lbl">Fuel Type</div><div class="val">${formData?.fuelType || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Insurance Company</div><div class="val">${formData?.insCompany || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Payment Mode</div><div class="val">${formData?.paymentMode || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">GVW / Cubic Capacity</div><div class="val">${formData?.gvwCc || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">No Claim Bonus (NCB %)</div><div class="val">${formData?.ncbPercent || '0'}%</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Net Premium</div><div class="val">₹${formData?.netPremium || '0'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Final Gross Premium</div><div class="val">₹${formData?.finalGrossPremium || '0'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Policy Expiry Date</div><div class="val">${formatToDateMonthYear(formData?.expDate) || 'N/A'}</div></div></div>
                ${needsCfExpiry(formData || {}) ? `
                <div class="col"><div class="box"><div class="lbl">CF Expiry Date</div><div class="val">${formData?.cfExpiryDate || 'N/A'}</div></div></div>` : ''}
                ${needsGujaratPermit(formData || {}) ? `
                <div class="col"><div class="box"><div class="lbl">Gujarat Permit Expiry Date</div><div class="val">${formData?.gujaratPermitExpiry || formData?.gujaratPermitExpiryDate || 'N/A'}</div></div></div>` : ''}
                ${needsNationalPermit(formData || {}) ? `
                <div class="col"><div class="box"><div class="lbl">National Permit Expiry Date</div><div class="val">${formData?.nationalPermitExpiry || formData?.nationalPermitExpiryDate || 'N/A'}</div></div></div>` : ''}
                <div class="col"><div class="box"><div class="lbl">PUC Expiry Date</div><div class="val">${formData?.pucExpiryDate || 'N/A'}</div></div></div>
                <div class="col"><div class="box"><div class="lbl">Hypothecation Bank</div><div class="val">${formData?.hypothecation || 'None'}</div></div></div>
              </div>

              ${docPagesHtml.join('')}
            </body>
          </html>
        `;

    const { uri: generatedPdfUri } = await Print.printToFileAsync({ html: htmlContent });
    const pdfBase64 = await FileSystem.readAsStringAsync(generatedPdfUri, {
      encoding: FileSystem.EncodingType.Base64
    });
    const pdfBytes = decode(pdfBase64);
    const pdfStoragePath = `lead-documents/${leadId}/${filePrefix}_${Date.now()}.pdf`;

    const { data: uploadData, error: uploadErr } = await supabase.storage
      .from('documents')
      .upload(pdfStoragePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: true
      });
    if (uploadErr || !uploadData) throw new Error(uploadErr?.message || 'PDF upload failed');
    const { data: { publicUrl } } = supabase.storage
      .from('documents')
      .getPublicUrl(pdfStoragePath);
    return publicUrl;
  };

  // Two PDFs: Full PDF (all documents, internal) + Company PDF (company documents only).
  const handleCompilePdf = async () => {
    setCompiling(true);
    try {
      const docsToCompile = submission?.documents || [];
      if (docsToCompile.length === 0) {
        Alert.alert('No Documents', 'Please upload at least one document before compiling.');
        return;
      }
      const companyDocs = docsToCompile.filter((d: any) => COMPANY_PDF_CATEGORIES.includes(d.category));

      let fullPdfUrl: string | null = null;
      let companyPdfUrl: string | null = null;
      let compilationErrorMsg = '';

      // Strategy 1: server compile-pdf returns both PDFs
      try {
        const res: any = await api.post(`/leads/${leadId}/policy-submission/compile-pdf`, {
          documents: docsToCompile,
          formData: formData || submission?.formData || {}
        });
        if (res?.compiledPdfUrl) {
          fullPdfUrl = res.compiledPdfUrl;
          companyPdfUrl = res.companyPdfUrl || null;
        }
      } catch (apiErr: any) {
        compilationErrorMsg = apiErr?.message || '';
      }

      // Strategy 2: build both on the device
      if (!fullPdfUrl) {
        try {
          fullPdfUrl = await buildAndUploadLocalPdf(docsToCompile, 'Full PDF (internal) — all documents', 'compiled_full_policy');
          companyPdfUrl = companyDocs.length > 0
            ? await buildAndUploadLocalPdf(companyDocs, 'Company PDF — documents for insurance company', 'compiled_company_policy')
            : null;
        } catch (localCompileErr: any) {
          console.warn('[Local compile failed]', localCompileErr);
          if (!compilationErrorMsg) compilationErrorMsg = localCompileErr?.message || 'Local print error';
        }
      }

      if (!fullPdfUrl) {
        throw new Error(compilationErrorMsg || 'Could not generate PDF');
      }

      setSubmission((prev: any) => ({
        ...prev,
        compiledPdfUrl: fullPdfUrl,
        companyPdfUrl
      }));

      // Persist directly to Supabase DB 'leads' table
      try {
        const { data: dbLead } = await supabase
          .from('leads')
          .select('customFields')
          .eq('id', leadId)
          .single();

        const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
        const prevSub = cf.policySubmission || {};

        await supabase
          .from('leads')
          .update({
            customFields: {
              ...cf,
              policySubmission: {
                ...prevSub,
                documents: docsToCompile,
                compiledPdfUrl: fullPdfUrl,
                companyPdfUrl,
                updatedAt: new Date().toISOString()
              }
            }
          })
          .eq('id', leadId);
      } catch (dbErr) {
        console.warn('[Direct compile-pdf save err]', dbErr);
      }

      Alert.alert(
        'PDFs Ready ✓',
        companyPdfUrl
          ? 'Company PDF and Full PDF (internal) have been created.'
          : 'Full PDF (internal) created. No company documents uploaded, so there is no Company PDF.'
      );

      if (onUpdated) onUpdated();
    } catch (err: any) {
      console.error('[compile pdf error]', err);
      Alert.alert('PDF Compilation Failed', err.message || 'Could not compile PDF');
    } finally {
      setCompiling(false);
    }
  };

  const handleSubmitToManager = async () => {
    const missing = getSubmitValidationErrors();
    if (missing.length > 0) {
      Alert.alert('Missing Details', `Please complete the following before submitting:\n\n• ${missing.join('\n• ')}`);
      return;
    }
    const docs = submission?.documents || [];

    if (!submission?.compiledPdfUrl) {
      Alert.alert('Single PDF Required', 'Please tap "Convert to PDF" first before submitting to manager.');
      return;
    }

    Alert.alert(
      'Submit to Manager',
      'Are you sure you want to submit this policy bundle for Manager Review?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: async () => {
            setSubmitting(true);
            try {
              const pdfUrl = submission?.compiledPdfUrl;

              // 1. Resolve manager name
              let managerName = lead?.assignee?.manager?.fullName || 'Operations Manager';
              try {
                if (!lead?.assignee?.manager?.fullName) {
                  const { data: mUsers } = await supabase
                    .from('users')
                    .select('fullName, role:roles(name)')
                    .eq('isActive', true)
                    .limit(10);
                  const m = mUsers?.find((u: any) => u.role?.name?.toLowerCase().includes('manager'));
                  if (m?.fullName) managerName = m.fullName;
                }
              } catch {}

              // 2. Persist Pending_Review status directly to Supabase DB
              try {
                const { data: dbLead } = await supabase
                  .from('leads')
                  .select('customFields')
                  .eq('id', leadId)
                  .single();

                const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
                const prevSub = cf.policySubmission || {};

                const updatedSubmission = {
                  ...prevSub,
                  documents: docs.length > 0 ? docs : (prevSub.documents || []),
                  formData: formData && Object.keys(formData).length > 0 ? formData : (prevSub.formData || {}),
                  compiledPdfUrl: pdfUrl || prevSub.compiledPdfUrl,
                  companyPdfUrl: submission?.companyPdfUrl ?? prevSub.companyPdfUrl ?? null,
                  status: 'Pending_Review',
                  managerName,
                  salesPersonName: user?.full_name || (user as any)?.fullName || 'Sales Executive',
                  submittedAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  history: [
                    ...(prevSub.history || []),
                    {
                      action: 'SUBMITTED',
                      by: user?.full_name || (user as any)?.fullName || 'Sales Executive',
                      userId: user?.id,
                      timestamp: new Date().toISOString(),
                      notes: `Submitted policy document bundle to manager (${managerName}) for review`
                    }
                  ]
                };

                await supabase
                  .from('leads')
                  .update({
                    customFields: {
                      ...cf,
                      policySubmission: updatedSubmission
                    }
                  })
                  .eq('id', leadId);
              } catch (dbErr) {
                console.warn('[Direct DB submit err]', dbErr);
              }

              // 3. Call backend endpoint with compiledPdfUrl in payload
              try {
                await api.post(`/leads/${leadId}/policy-submission/submit`, {
                  compiledPdfUrl: pdfUrl,
                  companyPdfUrl: submission?.companyPdfUrl || null
                });
              } catch (apiErr) {
                console.warn('[Submit API sync error]', apiErr);
              }

              setSubmission((prev: any) => ({
                ...prev,
                status: 'Pending_Review',
                managerName,
                submittedAt: new Date().toISOString()
              }));

              Alert.alert('Submitted Successfully! ✓', `Policy documents and details have been submitted to ${managerName} for verification.`);
              if (onUpdated) onUpdated();
            } catch (err: any) {
              Alert.alert('Submission Error', err.message || 'Could not submit');
            } finally {
              setSubmitting(false);
            }
          }
        }
      ]
    );
  };

  const handleManagerApprove = async () => {
    Alert.alert(
      'Approve Policy Bundle',
      'Confirm that all documents and rates are verified? This will mark the submission as Approved and ready for policy issuance.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              // 1. Direct Supabase DB update
              try {
                const { data: dbLead } = await supabase
                  .from('leads')
                  .select('customFields')
                  .eq('id', leadId)
                  .single();

                const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
                const prevSub = cf.policySubmission || {};

                await supabase
                  .from('leads')
                  .update({
                    customFields: {
                      ...cf,
                      policySubmission: {
                        ...prevSub,
                        status: 'Approved',
                        reviewedAt: new Date().toISOString(),
                        reviewedBy: user?.full_name || (user as any)?.fullName || 'Manager',
                        updatedAt: new Date().toISOString(),
                        history: [
                          ...(prevSub.history || []),
                          {
                            action: 'APPROVED',
                            by: user?.full_name || (user as any)?.fullName || 'Manager',
                            userId: user?.id,
                            timestamp: new Date().toISOString(),
                            notes: 'Approved by Manager on mobile app'
                          }
                        ]
                      }
                    }
                  })
                  .eq('id', leadId);
              } catch {}

              // 2. Call backend endpoint
              try {
                await api.post('/manager/submissions', {
                  leadId,
                  action: 'APPROVE',
                  notes: 'Approved by Manager on mobile app'
                });
              } catch {}

              setSubmission((prev: any) => ({
                ...prev,
                status: 'Approved',
                reviewedAt: new Date().toISOString(),
                reviewedBy: user?.full_name || (user as any)?.fullName || 'Manager'
              }));

              Alert.alert('Approved ✓', 'Policy documents approved.');
              if (onUpdated) onUpdated();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Approval failed');
            }
          }
        }
      ]
    );
  };

  const handleManagerRevert = async () => {
    if (!revertReason.trim()) {
      Alert.alert('Error', 'Please provide a reason for reverting.');
      return;
    }

    try {
      const reason = revertReason.trim();

      // 1. Direct Supabase DB update
      try {
        const { data: dbLead } = await supabase
          .from('leads')
          .select('customFields')
          .eq('id', leadId)
          .single();

        const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
        const prevSub = cf.policySubmission || {};

        await supabase
          .from('leads')
          .update({
            customFields: {
              ...cf,
              policySubmission: {
                ...prevSub,
                status: 'Reverted',
                revertReason: reason,
                reviewedAt: new Date().toISOString(),
                reviewedBy: user?.full_name || (user as any)?.fullName || 'Manager',
                updatedAt: new Date().toISOString(),
                history: [
                  ...(prevSub.history || []),
                  {
                    action: 'REVERTED',
                    by: user?.full_name || (user as any)?.fullName || 'Manager',
                    userId: user?.id,
                    timestamp: new Date().toISOString(),
                    notes: reason
                  }
                ]
              }
            }
          })
          .eq('id', leadId);
      } catch {}

      // 2. Call backend endpoint
      try {
        await api.post('/manager/submissions', {
          leadId,
          action: 'REVERT',
          notes: reason
        });
      } catch {}

      setShowRevertModal(false);
      setRevertReason('');
      setSubmission((prev: any) => ({
        ...prev,
        status: 'Reverted',
        revertReason: reason,
        reviewedAt: new Date().toISOString()
      }));

      Alert.alert('Reverted', 'Submission has been reverted to Sales Person with notes.');
      if (onUpdated) onUpdated();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Revert failed');
    }
  };

  const handleIssuePolicy = async () => {
    if (!policyNoInput.trim()) {
      Alert.alert('Error', 'Please enter the issued Policy Number.');
      return;
    }

    try {
      setIssuingPolicy(true);
      const policyNumber = policyNoInput.trim();
      const provider = providerInput.trim() || 'Go Digit';
      const premium = parseFloat(premiumInput) || 0;

      // 1. Create the policy on the server (policy record, payment ledger, renewal, monthly sheet).
      //    If this fails, stop — previously the error was swallowed and a fake success shown.
      await api.post('/manager/submissions', {
        leadId,
        action: 'ISSUE_POLICY',
        policyNumber,
        provider,
        totalPremium: premium,
        policyType: formData.policyType || POLICY_TYPE_NORMAL_FULL,
        policyData: {
          policyNumber,
          provider,
          premiumAmount: premium,
          type: formData.policyType || POLICY_TYPE_NORMAL_FULL
        }
      });

      setSubmission((prev: any) => ({
        ...prev,
        status: 'Issued',
        issuedPolicyNumber: policyNumber
      }));

      Alert.alert('Policy Issued Successfully! 🎉', 'Active policy created and synced with master monthly sheet.');
      setPolicyNoInput('');
      setPremiumInput('');
      if (onUpdated) onUpdated();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not issue policy');
    } finally {
      setIssuingPolicy(false);
    }
  };

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const previewPdf = async (url: string) => {
    if (!url) {
      Alert.alert('No PDF', 'Single PDF has not been compiled yet.');
      return;
    }
    const fullUrl = url.startsWith('http') ? url : `${LIVE_BASE_URL}${url}`;
    try {
      if (Platform.OS === 'web') {
        window.open(fullUrl, '_blank');
      } else {
        await WebBrowser.openBrowserAsync(fullUrl);
      }
    } catch (err) {
      Linking.openURL(fullUrl).catch(() => Alert.alert('Error', 'Could not open PDF viewer'));
    }
  };

  const downloadAndSavePdf = async (url: string, prefix = 'Policy_Bundle') => {
    if (!url) {
      Alert.alert('No PDF', 'Please convert to Single PDF first.');
      return;
    }
    const fullUrl = url.startsWith('http') ? url : `${LIVE_BASE_URL}${url}`;
    setDownloadingPdf(true);
    try {
      const cleanReg = (formData.regNo || lead?.vehicleNo || 'lead').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${prefix}_${cleanReg}_${Date.now()}.pdf`;
      const localUri = `${FileSystem.documentDirectory}${filename}`;

      const downloadResult = await FileSystem.downloadAsync(fullUrl, localUri);
      if (downloadResult.status !== 200) {
        throw new Error(`Download failed with status ${downloadResult.status}`);
      }

      await saveFileToDevice(localUri, filename, 'application/pdf');
    } catch (e: any) {
      Alert.alert('Save Failed', e.message || 'Could not save PDF to phone.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const status = submission?.status || 'Draft';
  const docsCount = submission?.documents?.length || 0;
  const allDocs: any[] = submission?.documents || [];
  const docSlots = documentSlotsFor(formData);
  const requiredSlots = docSlots.filter((slot) => slot.required);
  const requiredUploaded = requiredSlots.filter((slot) => allDocs.some((d: any) => d.category === slot.key)).length;
  const slotKeys = new Set(docSlots.map((slot) => slot.key));
  const olderDocs = allDocs.filter((d: any) => !slotKeys.has(d.category));
  const renderPdfButtons = () => {
    const rows = [
      { label: 'Company PDF', url: submission?.companyPdfUrl, prefix: 'Company_PDF' },
      { label: 'Full PDF (internal)', url: submission?.compiledPdfUrl, prefix: 'Full_PDF' },
    ].filter((r) => !!r.url);
    if (rows.length === 0) return null;
    return (
      <View style={{ gap: 8, marginTop: 8 }}>
        {rows.map((r) => (
          <View key={r.prefix} style={{ gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }}>{r.label}</Text>
            <View style={styles.pdfActionSubRow}>
              <Pressable style={[styles.viewPdfBtn, { flex: 1, justifyContent: 'center' }]} onPress={() => previewPdf(r.url)}>
                <Ionicons name="eye-outline" size={16} color={Colors.primary} />
                <Text style={styles.viewPdfBtnText}>Open</Text>
              </Pressable>
              <Pressable
                style={[styles.downloadPdfBtn, { flex: 1, justifyContent: 'center' }, downloadingPdf && { opacity: 0.7 }]}
                onPress={() => downloadAndSavePdf(r.url, r.prefix)}
                disabled={downloadingPdf}
              >
                {downloadingPdf ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.downloadPdfBtnText}>Download</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        ))}
        {!submission?.companyPdfUrl && (
          <Text style={{ fontSize: 11, color: '#64748B' }}>No Company PDF — none of the company documents are uploaded.</Text>
        )}
      </View>
    );
  };
  const inspectionHighlighted = inspectionVisible && !!formData.inspectionStatus && formData.inspectionStatus !== INSPECTION_NA;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Policy Documents & Flow</Text>
            <Text style={styles.headerSubTitle} numberOfLines={1}>{lead?.clientName || lead?.name || 'Customer'}</Text>
          </View>
          <View style={[styles.statusTag, getStatusBadgeStyle(status)]}>
            <Text style={styles.statusTagText}>{status === 'Pending_Review' ? 'Pending Review' : status}</Text>
          </View>
        </View>

        {/* Under Review Banner */}
        {status === 'Pending_Review' && (
          <View style={{
            backgroundColor: '#FFFBEB',
            borderBottomWidth: 1,
            borderBottomColor: '#FDE68A',
            paddingHorizontal: 16,
            paddingVertical: 10,
            flexDirection: 'row',
            alignItems: 'center'
          }}>
            <Ionicons name="time" size={18} color="#D97706" style={{ marginRight: 8 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#B45309' }}>
                UNDER MANAGER REVIEW
              </Text>
              <Text style={{ fontSize: 11, color: '#78350F', marginTop: 1 }}>
                Submitted to: <Text style={{ fontWeight: '700' }}>{submission?.managerName || lead?.assignee?.manager?.fullName || 'Assigned Manager'}</Text>
                {submission?.submittedAt ? ` • ${new Date(submission.submittedAt).toLocaleDateString()}` : ''}
              </Text>
            </View>
          </View>
        )}

        {/* Policy Issued Banner */}
        {(status === 'Policy_Issued' || status === 'Issued') && (
          <View style={{
            backgroundColor: '#ECFDF5',
            borderBottomWidth: 1,
            borderBottomColor: '#A7F3D0',
            paddingHorizontal: 16,
            paddingVertical: 10,
            gap: 6
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="checkmark-circle" size={20} color="#059669" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#065F46' }}>
                    POLICY ISSUED & ACTIVE
                  </Text>
                  <Text style={{ fontSize: 11, color: '#047857', marginTop: 1 }}>
                    #{submission?.issuedPolicyNumber || submission?.formData?.policyNumber || 'Active'} • {submission?.issuedProvider || submission?.formData?.provider || 'Torque'}
                  </Text>
                </View>
              </View>

              {/* View Issued PDF Button */}
              {submission?.issuedPolicyPdfUrl && (isManagerOrAdmin || submission?.visibleToSalesPerson !== false) && (
                <Pressable
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: '#059669',
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 6
                  }}
                  onPress={() => previewPdf(submission.issuedPolicyPdfUrl)}
                >
                  <Ionicons name="document-text" size={14} color="#FFFFFF" />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>View Policy PDF</Text>
                </Pressable>
              )}
            </View>

            {/* Sales Person Access Notice if restricted */}
            {!isManagerOrAdmin && submission?.visibleToSalesPerson === false && (
              <View style={{ backgroundColor: '#FEF2F2', padding: 6, borderRadius: 6, marginTop: 2 }}>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#B91C1C' }}>
                  🔒 Official document viewing restricted by manager. Contact your manager if access is required.
                </Text>
              </View>
            )}

            {/* Manager Visibility Toggle */}
            {isManagerOrAdmin && (
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: '#D1FAE5',
                marginTop: 2
              }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#065F46' }}>
                  Allow Sales Person to view policy PDF:
                </Text>
                <Switch
                  value={submission?.visibleToSalesPerson !== false}
                  onValueChange={async (val) => {
                    setSubmission((prev: any) => ({ ...prev, visibleToSalesPerson: val }));
                    try {
                      await api.post('/manager/submissions', {
                        leadId,
                        action: 'TOGGLE_VISIBILITY',
                        visibleToSalesPerson: val
                      });
                      const { data: dbLead } = await supabase
                        .from('leads')
                        .select('customFields')
                        .eq('id', leadId)
                        .single();
                      const cf = (dbLead?.customFields && typeof dbLead.customFields === 'object') ? (dbLead.customFields as any) : {};
                      const sub = cf.policySubmission || {};
                      await supabase
                        .from('leads')
                        .update({
                          customFields: {
                            ...cf,
                            policySubmission: { ...sub, visibleToSalesPerson: val, updatedAt: new Date().toISOString() }
                          }
                        })
                        .eq('id', leadId);
                    } catch {}
                  }}
                  trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            )}

            {/* Manager Revert to Sales Agent Banner */}
            {isManagerOrAdmin ? (
              <View style={{
                backgroundColor: '#EFF6FF',
                borderWidth: 1,
                borderColor: '#BFDBFE',
                borderRadius: 6,
                padding: 8,
                marginTop: 4,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8
              }}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="information-circle" size={16} color="#1D4ED8" />
                  <Text style={{ fontSize: 11, color: '#1E40AF', flex: 1 }}>
                    Need any document re-uploaded or modified? You may revert this lead back to the assigned sales agent.
                  </Text>
                </View>
                <Pressable
                  style={{
                    backgroundColor: '#DC2626',
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 6,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4
                  }}
                  onPress={() => setShowRevertModal(true)}
                >
                  <Ionicons name="arrow-undo" size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>Revert</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{
                backgroundColor: '#F8FAFC',
                borderWidth: 1,
                borderColor: '#E2E8F0',
                borderRadius: 6,
                padding: 8,
                marginTop: 4,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6
              }}>
                <Ionicons name="lock-closed" size={14} color="#64748B" />
                <Text style={{ fontSize: 11, color: '#475569', flex: 1 }}>
                  Policy data and documents are verified & approved. If any re-upload is required, please ask your manager to revert this lead back to you.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Navigation Tabs */}
        <View style={styles.tabsRow}>
          <Pressable
            style={[styles.tabBtn, activeTab === 'form' && styles.tabBtnActive]}
            onPress={() => setActiveTab('form')}
          >
            <Ionicons name="document-text-outline" size={16} color={activeTab === 'form' ? Colors.primary : Colors.textMuted} />
            <Text style={[styles.tabText, activeTab === 'form' && styles.tabTextActive]}>25 Policy Fields</Text>
          </Pressable>

          <Pressable
            style={[styles.tabBtn, activeTab === 'docs' && styles.tabBtnActive]}
            onPress={() => setActiveTab('docs')}
          >
            <Ionicons name="cloud-upload-outline" size={16} color={activeTab === 'docs' ? Colors.primary : Colors.textMuted} />
            <Text style={[styles.tabText, activeTab === 'docs' && styles.tabTextActive]}>Docs ({requiredUploaded}/{requiredSlots.length})</Text>
          </Pressable>

          {isManagerOrAdmin && (
            <Pressable
              style={[styles.tabBtn, activeTab === 'manager' && styles.tabBtnActive]}
              onPress={() => setActiveTab('manager')}
            >
              <Ionicons name="shield-checkmark-outline" size={16} color={activeTab === 'manager' ? Colors.primary : Colors.textMuted} />
              <Text style={[styles.tabText, activeTab === 'manager' && styles.tabTextActive]}>Manager Review</Text>
            </Pressable>
          )}
        </View>

        {loading ? (
          <View style={styles.centerView}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.mutedText}>Loading submission data...</Text>
          </View>
        ) : (
          <ScrollView style={styles.contentScroll} contentContainerStyle={{ paddingBottom: 100 }}>
            
            {/* TAB 1: FORM FIELDS */}
            {activeTab === 'form' && (
              <View style={styles.tabContent}>
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCardTitle}>Vehicle & Policy Basics</Text>
                  
                  <FormField label="Registration No (Reg No)" value={formData.regNo} onChange={(v: string) => handleFieldChange('regNo', v)} placeholder="e.g. GJ18AV5577" />
                  <DropdownSelect
                    label="Vehicle Category *"
                    value={formData.vehicleClass || ''}
                    options={VEHICLE_CLASS_OPTIONS}
                    onSelect={(v: string) => handleVehicleStepChange('vehicleClass', v)}
                    placeholder="Select Vehicle Category"
                  />
                  {!!formData.vehicleClass && (
                    <DropdownSelect
                      label="Vehicle Type *"
                      value={formData.vehicleSub || ''}
                      options={VEHICLE_SUB_OPTIONS[formData.vehicleClass] || []}
                      onSelect={(v: string) => handleVehicleStepChange('vehicleSub', v)}
                      placeholder="Select Vehicle Type"
                    />
                  )}
                  {!!formData.vehicleClass && (
                    <FormField
                      label="Vehicle Description"
                      value={formData.vehicleDescription || ''}
                      onChange={(v: string) => handleFieldChange('vehicleDescription', v)}
                      placeholder="Make / model / notes"
                      multiline
                    />
                  )}
                  {showsRateType(formData.vehicleSub) && (
                    <DropdownSelect
                      label="Rate"
                      value={formData.rateType || ''}
                      options={RATE_TYPE_OPTIONS}
                      onSelect={(v: string) => handleFieldChange('rateType', v)}
                      placeholder="Select Rate"
                    />
                  )}
                  {formData.vehicleSub === GCV_HEAVY && (
                    <>
                      <FormField
                        label="Enter GVW (kg) *"
                        value={formData.gvw || ''}
                        onChange={(v: string) => handleVehicleStepChange('gvw', v.replace(/[^0-9]/g, ''))}
                        placeholder="e.g. 9000"
                        keyboardType="number-pad"
                      />
                      {!!formData.gvwClass && (
                        <View style={{ alignSelf: 'flex-start', backgroundColor: '#EEF2FF', borderWidth: 1, borderColor: '#C7D2FE', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#3730A3' }}>
                            {formData.gvwClass} · {GVW_CLASS_RANGE[formData.gvwClass]}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                  {needsGujaratPermit(formData) && (
                    <View style={{ backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 8, padding: 8, marginBottom: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309' }}>
                        ⚠️ Gujarat Permit Compulsory for this vehicle category.
                      </Text>
                    </View>
                  )}
                  <DropdownSelect
                    label="Body Type"
                    value={formData.bodyType || ''}
                    options={BODY_TYPE_OPTIONS}
                    onSelect={(v: string) => handleFieldChange('bodyType', v)}
                    placeholder="Select Body Type"
                  />
                  <DropdownSelect
                    label="Fuel Type"
                    value={formData.fuelType || ''}
                    options={FUEL_TYPE_OPTIONS}
                    onSelect={(v: string) => handleFieldChange('fuelType', v)}
                    placeholder="Select Fuel Type"
                  />
                  <DropdownSelect
                    label="Policy Type"
                    value={formData.policyType}
                    options={policyTypeOptionsFor(formData.policyType)}
                    onSelect={handlePolicyTypeChange}
                    placeholder="Select Policy Type"
                  />
                  {ncbVisible && (
                    <>
                      <DropdownSelect
                        label="NCB"
                        value={formData.ncbStatus || ''}
                        options={NCB_STATUS_OPTIONS}
                        onSelect={handleNcbStatusChange}
                        placeholder="Select NCB"
                      />
                      {formData.ncbStatus === NCB_WITH && (
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: -4, marginBottom: 8 }}>
                          ⚠️ NCB confirmation screenshot required (upload in Documents)
                        </Text>
                      )}
                      {formData.ncbStatus === NCB_WITHOUT && (
                        <DropdownSelect
                          label="Without NCB reason *"
                          value={formData.ncbReason || ''}
                          options={NCB_REASON_OPTIONS}
                          onSelect={(v: string) => handleFieldChange('ncbReason', v)}
                          placeholder="Select reason"
                        />
                      )}
                    </>
                  )}
                  <DropdownSelect
                    label="Customer Type"
                    value={formData.customerType}
                    options={CUSTOMER_TYPE_OPTIONS}
                    onSelect={(v: string) => handleFieldChange('customerType', v)}
                    placeholder="Select Customer Type"
                  />
                  <DropdownSelect
                    label="Customer Category"
                    value={formData.customerCategory}
                    options={CUSTOMER_CATEGORY_OPTIONS}
                    onSelect={(v: string) => handleFieldChange('customerCategory', v)}
                    placeholder="Select Customer Category"
                  />
                  <DatePickerSelector
                    label="Policy Expiry Date"
                    value={formData.expDate}
                    onChange={(v: string) => handleFieldChange('expDate', v)}
                    placeholder="Select Policy Expiry Date (DD/MM/YYYY)"
                    format="DD/MM/YYYY"
                  />
                  {needsCfExpiry(formData) && (
                    <DatePickerSelector
                      label="CF Expiry Date"
                      value={formData.cfExpiryDate || ''}
                      onChange={(v: string) => handleFieldChange('cfExpiryDate', v)}
                      placeholder="Select CF Expiry Date (DD/MM/YYYY)"
                      format="DD/MM/YYYY"
                    />
                  )}
                  {needsGujaratPermit(formData) && (
                    <DatePickerSelector
                      label="Gujarat Permit Expiry Date"
                      value={formData.gujaratPermitExpiry || ''}
                      onChange={(v: string) => handleFieldChange('gujaratPermitExpiry', v)}
                      placeholder="Select Gujarat Permit Expiry (DD/MM/YYYY)"
                      format="DD/MM/YYYY"
                    />
                  )}
                  {needsNationalPermit(formData) && (
                    <DatePickerSelector
                      label="National Permit Expiry Date"
                      value={formData.nationalPermitExpiry || ''}
                      onChange={(v: string) => handleFieldChange('nationalPermitExpiry', v)}
                      placeholder="Select National Permit Expiry (DD/MM/YYYY)"
                      format="DD/MM/YYYY"
                    />
                  )}
                  <DatePickerSelector
                    label="PUC Expiry Date"
                    value={formData.pucExpiryDate || ''}
                    onChange={(v: string) => handleFieldChange('pucExpiryDate', v)}
                    placeholder="Select PUC Expiry Date (DD/MM/YYYY)"
                    format="DD/MM/YYYY"
                  />
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCardTitle}>Contact & Commercials</Text>
                  
                  <FormField label="Mobile No 1" value={formData.mobileNo1} onChange={(v: string) => handleFieldChange('mobileNo1', v)} placeholder="Primary Mobile" />
                  <FormField label="Mobile No 2" value={formData.mobileNo2} onChange={(v: string) => handleFieldChange('mobileNo2', v)} placeholder="Secondary Mobile" />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <FormField label="Name" value={formData.customerFirstName} onChange={(v: string) => handleFieldChange('customerFirstName', v)} placeholder="Name" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <FormField label="Surname" value={formData.customerSurname} onChange={(v: string) => handleFieldChange('customerSurname', v)} placeholder="Surname" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <FormField label="City" value={formData.customerCity} onChange={(v: string) => handleFieldChange('customerCity', v)} placeholder="City" />
                    </View>
                  </View>
                  <DropdownSelect
                    label="Segment"
                    value={formData.rateCategoryId || ''}
                    options={segmentOptions}
                    onSelect={handleSegmentChange}
                    placeholder="Select Segment"
                  />
                  {!!formData.rateCategoryId && (
                    <DropdownSelect
                      label="Insurance Company"
                      value={formData.rateCompanyId || ''}
                      options={companyOptions}
                      onSelect={handleRateCompanyChange}
                      placeholder={companyOptions.length ? 'Select Insurance Company' : 'No companies for this segment'}
                    />
                  )}
                  <FormField label="Net Premium (₹)" value={formData.netPremium} onChange={(v: string) => handleFieldChange('netPremium', v.replace(/[^0-9.]/g, ''))} placeholder="e.g. 15000" keyboardType="number-pad" />
                  <FormField label="Total Premium (with GST) (₹)" value={formData.totalPremium} onChange={(v: string) => handleFieldChange('totalPremium', v.replace(/[^0-9.]/g, ''))} placeholder="e.g. 17700" keyboardType="number-pad" />
                  <FormField label="Approved Rate (auto)" value={formData.rate} placeholder={quoteStatus === 'loading' ? 'Calculating…' : 'Select company and enter premiums'} editable={false} />
                  {quoteStatus === 'notfound' && (
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: -4, marginBottom: 8 }}>
                      No rate set for this company/segment
                    </Text>
                  )}
                  {quoteStatus === 'error' && (
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#B91C1C', marginTop: -4, marginBottom: 8 }}>
                      Could not get the rate. Check your connection.
                    </Text>
                  )}
                  {quoteStatus === 'found' && !!quoteRemarks && (
                    <Text style={{ fontSize: 11, color: '#475569', marginTop: -4, marginBottom: 8 }}>{quoteRemarks}</Text>
                  )}
                  <FormField label="Rs from Customer (₹)" value={formData.rsFromCustomer} onChange={(v: string) => handleFieldChange('rsFromCustomer', v.replace(/[^0-9.]/g, ''))} placeholder="e.g. 18500" keyboardType="number-pad" />
                  <DropdownSelect
                    label="Payment Mode"
                    value={formData.paymentMode}
                    options={PAYMENT_MODE_OPTIONS}
                    onSelect={(v: string) => handleFieldChange('paymentMode', v)}
                    placeholder="Select Payment Mode"
                  />

                  {isChequeMode(formData.paymentMode) && (
                    <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 10, padding: 10, gap: 8, marginBottom: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A' }}>Cheque Deposit Details</Text>
                      <FormField
                        label="Deposit Amount (₹) *"
                        value={formData.chequeDepositAmount || ''}
                        onChange={(v: string) => handleFieldChange('chequeDepositAmount', v)}
                        placeholder="e.g. 25000"
                        keyboardType="number-pad"
                      />
                      <DatePickerSelector
                        label="Cheque Deposit Date *"
                        value={formData.chequeDepositDate || ''}
                        onChange={(v: string) => handleFieldChange('chequeDepositDate', v)}
                        placeholder="Select Deposit Date (DD/MM/YYYY)"
                        format="DD/MM/YYYY"
                      />
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E40AF' }}>
                        📷 Upload the Cheque Photo in the Documents tab (if applicable).
                      </Text>
                    </View>
                  )}

                  {formData.paymentMode === 'other' && (
                    <FormField
                      label="Description"
                      value={formData.otherPaymentDescription || ''}
                      onChange={(v: string) => handleFieldChange('otherPaymentDescription', v)}
                      placeholder="Cashback Jama hoy, bijo koi hisab hoy etc."
                      multiline
                    />
                  )}

                  {bakiVisible && (
                    <View style={styles.conditionalCreditCard}>
                      <View style={styles.conditionalCreditHeader}>
                        <Ionicons name="calendar" size={16} color="#7C3AED" />
                        <Text style={styles.conditionalCreditTitle}>
                          {isCreditMode(formData.paymentMode) ? 'Credit Payment Details' : 'Payment Received'}
                        </Text>
                      </View>

                      {formData.paymentMode === 'staff_salary' && (
                        <FormField label="Employee" value={formData.staffSalaryUserName || staffName} editable={false} />
                      )}

                      <FormField
                        label="Note"
                        value={formData.paymentNote || ''}
                        onChange={(v: string) => handleFieldChange('paymentNote', v)}
                        placeholder="Add money from policy to money from customer"
                        multiline
                      />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <FormField
                            label="Received ₹"
                            value={formData.receivedAmount || ''}
                            onChange={(v: string) => handleFieldChange('receivedAmount', v.replace(/[^0-9.]/g, ''))}
                            placeholder="e.g. 30000"
                            keyboardType="number-pad"
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <FormField label="Baki ₹" value={bakiValue} editable={false} />
                        </View>
                      </View>
                      {receivedTooHigh && (
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626', marginTop: -4, marginBottom: 8 }}>
                          Received can&apos;t be more than Rs from Customer
                        </Text>
                      )}
                      <DatePickerSelector
                        label={Number(bakiValue) > 0 ? 'Due Date *' : 'Due Date'}
                        value={formData.creditDueDate || ''}
                        onChange={(v: string) => handleFieldChange('creditDueDate', v)}
                        placeholder="Select Due Date (DD/MM/YYYY)"
                        format="DD/MM/YYYY"
                      />
                      {isCreditMode(formData.paymentMode) && (
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#6D28D9', marginBottom: 8 }}>
                          ⓘ Needs manager approval before the policy is issued
                        </Text>
                      )}
                      {formData.paymentMode === 'staff_salary' && (
                        <Text style={{ fontSize: 11, color: '#6D28D9', marginBottom: 8 }}>
                          The Baki amount will be added as your upaad and deducted from your salary in the due-date month after manager approval.
                        </Text>
                      )}

                      {formData.paymentMode === 'credit' && (
                        <View style={styles.conditionalUploadCard}>
                          <View style={styles.conditionalUploadHeader}>
                            <Ionicons name="image-outline" size={16} color="#7C3AED" />
                            <Text style={styles.conditionalUploadTitle}>Amount & Due Date Confirmation SS *</Text>
                            {(submission?.documents || []).filter((d: any) => d.category === 'AMOUNT_DUE_DATE_SS').length > 0 && (
                              <View style={styles.badgeSuccess}>
                                <Ionicons name="checkmark-circle" size={12} color="#059669" />
                                <Text style={styles.badgeSuccessText}>Uploaded</Text>
                              </View>
                            )}
                          </View>

                          <Pressable
                            style={styles.uploadDocBtn}
                            onPress={() => {
                              handlePickDocument('AMOUNT_DUE_DATE_SS');
                              handleFieldChange('amountDueDateMsgSS', 'Yes (Uploaded)');
                            }}
                            disabled={uploadingCategory === 'AMOUNT_DUE_DATE_SS'}
                          >
                            <Ionicons name="cloud-upload-outline" size={16} color="#7C3AED" />
                            <Text style={[styles.uploadDocBtnText, { color: '#7C3AED' }]}>
                              {uploadingCategory === 'AMOUNT_DUE_DATE_SS' ? 'Uploading...' : 'Upload Confirmation Screenshot'}
                            </Text>
                          </Pressable>

                          {(submission?.documents || []).filter((d: any) => d.category === 'AMOUNT_DUE_DATE_SS').map((doc: any) => (
                            <View key={doc.id || doc.filePath} style={styles.uploadedDocRow}>
                              <Ionicons name="image" size={16} color="#7C3AED" />
                              <Text style={styles.uploadedDocName} numberOfLines={1}>
                                {doc.fileName || 'Confirmation_SS.jpg'}
                              </Text>
                              <Pressable onPress={() => handleDeleteDoc(doc.id, 'AMOUNT_DUE_DATE_SS')}>
                                <Ionicons name="trash-outline" size={16} color="#E11D48" />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  )}

                  {/* Customer confirmation: one combined WhatsApp message */}
                  <View style={styles.editableMsgCard}>
                    <View style={styles.activeTemplateBanner}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.editableMsgTitle}>Customer Confirmation Message</Text>
                        <Text style={styles.activeTemplateDesc}>All details in one WhatsApp message</Text>
                      </View>
                      <Pressable style={styles.sendWhatsAppBtn} onPress={handleSendWhatsApp}>
                        <Ionicons name="logo-whatsapp" size={14} color="#FFFFFF" />
                        <Text style={styles.sendWhatsAppBtnText}>Share on WhatsApp</Text>
                      </Pressable>
                    </View>
                    <Text style={[styles.editableMsgInput, { minHeight: 0 }]} selectable>
                      {buildCombinedMessage()}
                    </Text>
                  </View>
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCardTitle}>HP, Inspection & Description</Text>

                      <DropdownSelect
                        label="HP (Hypothecation)"
                        value={hpSelection}
                        options={HP_OPTIONS}
                        onSelect={(v: string) => {
                          setHpSelection(v);
                          if (v === 'As per RC') {
                            handleFieldChange('hpDetails', 'As per RC');
                          } else if (v === 'NO HP') {
                            handleFieldChange('hpDetails', 'NO HP');
                          } else {
                            if (!formData.hpDetails || formData.hpDetails.toLowerCase() === 'as per rc' || formData.hpDetails.toUpperCase() === 'NO HP') {
                              handleFieldChange('hpDetails', '');
                            }
                          }
                        }}
                        placeholder="Select HP"
                      />
                      {hpSelection === 'Other' && (
                        <FormField
                          label="Specify HP Details (Manual Type)"
                          value={formData.hpDetails && formData.hpDetails.toLowerCase() !== 'as per rc' && formData.hpDetails.toUpperCase() !== 'NO HP' ? formData.hpDetails : ''}
                          onChange={(v: string) => handleFieldChange('hpDetails', v)}
                          placeholder="Type Bank or Financier Name"
                        />
                      )}
                      {inspectionVisible && (
                        <DropdownSelect
                          label="Inspection"
                          value={formData.inspectionStatus || INSPECTION_NA}
                          options={INSPECTION_STATUS_OPTION_LIST}
                          onSelect={(v: string) => handleFieldChange('inspectionStatus', v)}
                          placeholder="Select Inspection Status"
                        />
                      )}

                      {inspectionHighlighted && (
                        <View style={styles.conditionalUploadCard}>
                          <View style={styles.conditionalUploadHeader}>
                            <Ionicons name="document-attach-outline" size={16} color={Colors.primary} />
                            <Text style={styles.conditionalUploadTitle}>Upload Inspection Report</Text>
                            {(submission?.documents || []).filter((d: any) => d.category === 'INSPECTION_REPORT').length > 0 && (
                              <View style={styles.badgeSuccess}>
                                <Ionicons name="checkmark-circle" size={12} color="#059669" />
                                <Text style={styles.badgeSuccessText}>Uploaded</Text>
                              </View>
                            )}
                          </View>

                          <Pressable
                            style={styles.uploadDocBtn}
                            onPress={() => handlePickDocument('INSPECTION_REPORT')}
                            disabled={uploadingCategory === 'INSPECTION_REPORT'}
                          >
                            <Ionicons name="cloud-upload-outline" size={16} color={Colors.primary} />
                            <Text style={styles.uploadDocBtnText}>
                              {uploadingCategory === 'INSPECTION_REPORT' ? 'Uploading...' : 'Upload Inspection Report (PDF/Image)'}
                            </Text>
                          </Pressable>

                          {(submission?.documents || []).filter((d: any) => d.category === 'INSPECTION_REPORT').map((doc: any) => (
                            <View key={doc.id || doc.filePath} style={styles.uploadedDocRow}>
                              <Ionicons name="document-text" size={16} color={Colors.primary} />
                              <Text style={styles.uploadedDocName} numberOfLines={1}>
                                {doc.fileName || 'Inspection_Report.pdf'}
                              </Text>
                              <Pressable onPress={() => handleDeleteDoc(doc.id, 'INSPECTION_REPORT')}>
                                <Ionicons name="trash-outline" size={16} color="#E11D48" />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      )}
                      <FormField label="Description / Remarks" value={formData.description} onChange={(v: string) => handleFieldChange('description', v)} placeholder="Special notes..." multiline />
                </View>

                <Pressable
                  style={[styles.primaryActionBtn, saving && { opacity: 0.7 }]}
                  onPress={async () => {
                    await handleSaveDraft(true);
                    setActiveTab('docs');
                  }}
                  disabled={saving}
                >
                  <Text style={styles.primaryActionBtnText}>{saving ? 'Saving...' : 'Continue'}</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            )}

            {/* TAB 2: DOCUMENTS & MERGE PDF */}
            {activeTab === 'docs' && (
              <View style={styles.tabContent}>
                
                {/* Compiled Single PDF Card */}
                <View style={styles.compiledCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={styles.pdfIconWrap}>
                      <Ionicons name="document-attach" size={24} color="#10B981" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.compiledTitle}>Company PDF + Full PDF</Text>
                      <Text style={styles.compiledDesc}>
                        {submission?.compiledPdfUrl ? 'Compiled and ready for Manager' : 'Upload docs below & convert to PDF'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.compiledBtnRow}>
                    <Pressable
                      style={[styles.compileBtn, compiling && { opacity: 0.7 }]}
                      onPress={handleCompilePdf}
                      disabled={compiling || docsCount === 0}
                    >
                      {compiling ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons name="sync-outline" size={16} color="#FFFFFF" />
                      )}
                      <Text style={styles.compileBtnText}>{compiling ? 'Creating PDFs...' : 'Convert to PDF (Company + Full)'}</Text>
                    </Pressable>

                    {renderPdfButtons()}
                  </View>
                </View>

                {/* Document slots */}
                <Text style={styles.sectionHeaderTitle}>
                  Upload Documents ({requiredUploaded}/{requiredSlots.length} required)
                </Text>

                {docSlots.map((reqDoc, idx) => {
                  const attachedFiles = allDocs.filter((d: any) => d.category === reqDoc.key);
                  const isUploadingThis = uploadingCategory === reqDoc.key;

                  return (
                    <View
                      key={reqDoc.key}
                      style={[
                        styles.docSlotCard,
                        attachedFiles.length > 0 && styles.docSlotCardUploaded,
                        reqDoc.key === INSPECTION_REPORT_CATEGORY && inspectionHighlighted && attachedFiles.length === 0 && { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: attachedFiles.length > 0 ? 8 : 0 }}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.docSlotLabel}>{idx + 1}. {reqDoc.label}</Text>
                            {reqDoc.required && (
                              <View style={{ backgroundColor: '#FEE2E2', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#DC2626' }}>Required</Text>
                              </View>
                            )}
                          </View>
                          {reqDoc.key === INSPECTION_REPORT_CATEGORY && inspectionHighlighted && (
                            <Text style={styles.docSlotDesc}>Upload Inspection Report (inspection: {formData.inspectionStatus})</Text>
                          )}
                          {reqDoc.key === NCB_CONFIRMATION_CATEGORY && (
                            <Text style={styles.docSlotDesc}>NCB confirmation screenshot required</Text>
                          )}
                        </View>

                        {attachedFiles.length < 15 && (
                          <Pressable
                            style={[styles.uploadSlotBtn, styles.uploadSlotBtnPrimary]}
                            onPress={() => handlePickDocument(reqDoc.key)}
                            disabled={isUploadingThis}
                          >
                            {isUploadingThis ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
                                <Text style={styles.uploadSlotBtnText}>
                                  {attachedFiles.length > 0 ? 'Add File' : 'Upload'}
                                </Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>

                      {attachedFiles.length > 0 && (
                        <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8, marginTop: 4, gap: 6 }}>
                          {attachedFiles.map((uploaded: any, uIdx: number) => (
                            <View key={uploaded.id || uIdx} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8FAFC', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 }}>
                                <Ionicons name="document-text" size={16} color="#059669" />
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155', flex: 1 }} numberOfLines={1}>
                                  {uploaded.fileName || `${reqDoc.key}_${uIdx + 1}.jpg`}
                                </Text>
                              </View>
                              <View style={{ flexDirection: 'row', gap: 4 }}>
                                <Pressable
                                  style={{ padding: 6, backgroundColor: '#E0F2FE', borderRadius: 6 }}
                                  onPress={() => previewPdf(uploaded.filePath)}
                                >
                                  <Ionicons name="eye-outline" size={14} color="#0369A1" />
                                </Pressable>
                                <Pressable
                                  style={{ padding: 6, backgroundColor: '#FEE2E2', borderRadius: 6 }}
                                  onPress={() => handleDeleteDoc(uploaded.id, reqDoc.key)}
                                >
                                  <Ionicons name="trash-outline" size={14} color="#B91C1C" />
                                </Pressable>
                              </View>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}

                {olderDocs.length > 0 && (
                  <View style={[styles.docSlotCard, { gap: 6 }]}>
                    <Text style={styles.docSlotLabel}>Older uploads</Text>
                    {olderDocs.map((uploaded: any, uIdx: number) => (
                      <View key={uploaded.id || `old_${uIdx}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8FAFC', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B' }} numberOfLines={1}>
                            {uploaded.categoryLabel || DOCUMENT_CATEGORIES[uploaded.category] || uploaded.category}
                          </Text>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }} numberOfLines={1}>
                            {uploaded.fileName || `${uploaded.category}_${uIdx + 1}`}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 4 }}>
                          <Pressable style={{ padding: 6, backgroundColor: '#E0F2FE', borderRadius: 6 }} onPress={() => previewPdf(uploaded.filePath)}>
                            <Ionicons name="eye-outline" size={14} color="#0369A1" />
                          </Pressable>
                          <Pressable style={{ padding: 6, backgroundColor: '#FEE2E2', borderRadius: 6 }} onPress={() => handleDeleteDoc(uploaded.id, uploaded.category)}>
                            <Ionicons name="trash-outline" size={14} color="#B91C1C" />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Submit to Manager Button */}
                <View style={{ marginTop: 20 }}>
                  <Pressable
                    style={[
                      styles.submitManagerBtn,
                      (!submission?.compiledPdfUrl || submitting) && { opacity: 0.6 }
                    ]}
                    onPress={handleSubmitToManager}
                    disabled={!submission?.compiledPdfUrl || submitting}
                  >
                    <Ionicons name="send" size={18} color="#FFFFFF" />
                    <Text style={styles.submitManagerBtnText}>
                      {submitting ? 'Submitting...' : 'Submit to Manager for Approval'}
                    </Text>
                  </Pressable>
                  {!submission?.compiledPdfUrl && (
                    <Text style={styles.helperNotice}>
                      * You must tap &quot;Convert to PDF&quot; before submitting to manager.
                    </Text>
                  )}
                </View>
              </View>
            )}

            {/* TAB 3: MANAGER REVIEW & POLICY ISSUANCE */}
            {activeTab === 'manager' && isManagerOrAdmin && (
              <View style={styles.tabContent}>
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCardTitle}>Manager Verification & Actions</Text>
                  <Text style={styles.mutedText}>
                    Review the Single Compiled PDF, verify payment & rates, then Approve or Revert.
                  </Text>

                  {submission?.compiledPdfUrl ? (
                    renderPdfButtons()
                  ) : (
                    <View style={styles.warningBox}>
                      <Ionicons name="alert-circle-outline" size={18} color="#D97706" />
                      <Text style={styles.warningBoxText}>Sales Person has not compiled Single PDF yet.</Text>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                    <Pressable
                      style={styles.approveBtn}
                      onPress={handleManagerApprove}
                    >
                      <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                      <Text style={styles.approveBtnText}>Approve Documents ✓</Text>
                    </Pressable>

                    <Pressable
                      style={styles.revertBtn}
                      onPress={() => setShowRevertModal(true)}
                    >
                      <Ionicons name="close-circle" size={18} color="#FFFFFF" />
                      <Text style={styles.revertBtnText}>Revert with Notes</Text>
                    </Pressable>
                  </View>
                </View>

                {/* Final Policy Issuance Card */}
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCardTitle}>Final Issued Policy (Activate Lead)</Text>
                  <Text style={styles.mutedText}>
                    Once the insurance company issues the policy, fill in the policy number and confirm. This converts the lead into an active policy.
                  </Text>

                  <FormField
                    label="Issued Policy Number *"
                    value={policyNoInput}
                    onChange={setPolicyNoInput}
                    placeholder="e.g. POL-2026-88992"
                  />
                  <FormField
                    label="Insurance Provider"
                    value={providerInput}
                    onChange={setProviderInput}
                    placeholder="e.g. Go Digit, ICICI Lombard"
                  />
                  <FormField
                    label="Final Premium (₹)"
                    value={premiumInput}
                    onChange={setPremiumInput}
                    placeholder="e.g. 18500"
                  />

                  <Pressable
                    style={[styles.issuePolicyBtn, issuingPolicy && { opacity: 0.7 }]}
                    onPress={handleIssuePolicy}
                    disabled={issuingPolicy}
                  >
                    <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
                    <Text style={styles.issuePolicyBtnText}>
                      {issuingPolicy ? 'Issuing Policy...' : 'Issue Final Policy & Sync Sheet'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

          </ScrollView>
        )}

        {/* Revert Modal */}
        <Modal visible={showRevertModal} transparent animationType="fade" onRequestClose={() => setShowRevertModal(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.revertModalCard}>
              <Text style={styles.revertModalTitle}>Revert Policy Submission</Text>
              <Text style={styles.mutedText}>Explain what needs correction to the sales person:</Text>
              <TextInput
                style={styles.revertInput}
                placeholder="e.g. Missing PAN card clear copy, incorrect vehicle model..."
                placeholderTextColor={Colors.textLight}
                value={revertReason}
                onChangeText={setRevertReason}
                multiline
              />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <Pressable style={styles.cancelModalBtn} onPress={() => setShowRevertModal(false)}>
                  <Text style={styles.cancelModalBtnText}>Cancel</Text>
                </Pressable>
                <Pressable style={styles.confirmRevertBtn} onPress={handleManagerRevert}>
                  <Text style={styles.confirmRevertBtnText}>Revert Submission</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

      </View>
    </Modal>
  );
}

export const POLICY_TYPE_OPTIONS = POLICY_TYPE_OPTION_LIST;

export const CUSTOMER_TYPE_OPTIONS = [
  { label: 'New', value: 'New' },
  { label: 'Existing', value: 'Existing' },
];

export const CUSTOMER_CATEGORY_OPTIONS = [
  { label: 'OPC-Our Premium Customer', value: 'OPC-Our Premium Customer' },
  { label: 'SVC Single Vehicle Customer', value: 'SVC Single Vehicle Customer' },
  { label: 'MVC Multiple Vehicle Customer', value: 'MVC Multiple Vehicle Customer' },
  { label: 'FC- Firm/Company', value: 'FC- Firm/Company' },
  { label: 'Sub- Sub Agent', value: 'Sub- Sub Agent' },
  { label: 'BDG- Broker/Dealer/Garage', value: 'BDG- Broker/Dealer/Garage' },
];

export const HP_OPTIONS = [
  { label: 'As per RC', value: 'As per RC' },
  { label: 'NO HP', value: 'NO HP' },
  { label: 'Other', value: 'Other' },
];

export const INSPECTION_STATUS_OPTIONS = INSPECTION_STATUS_OPTION_LIST;

export const PAYMENT_MODE_OPTIONS = [
  { label: '1. Cash', value: 'cash' },
  { label: '2. Online', value: 'online' },
  { label: '3. Customer Cheque', value: 'customer_cheque' },
  { label: '4. Credit / Payment Baki', value: 'credit' },
  { label: '5. Other', value: 'other' },
  { label: '6. Cheque to Torque', value: 'cheque_torque_ac' },
  { label: "7. Staff's Salary", value: 'staff_salary' },
  { label: '8. Policy api ne payment levu', value: 'policy_api_ne_payment_levu' },
  { label: '9. Link ready rakhvi', value: 'link_ready_rakhvi' },
  { label: "10. NEFT / RTGS to Company's AC", value: 'neft_rtgs_company_ac' },
];

export const NCB_OPTIONS = NCB_STATUS_OPTIONS;

export const YES_NO_OPTIONS = [
  { label: 'Yes', value: 'Yes' },
  { label: 'No', value: 'No' },
];

function DropdownSelect({
  label,
  value,
  options,
  onSelect,
  placeholder = 'Select option',
}: {
  label: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  onSelect: (value: string) => void;
  placeholder?: string;
}) {
  const [modalVisible, setModalVisible] = useState(false);
  const selected =
    options.find((o) => o.value.toLowerCase() === (value || '').toLowerCase()) ||
    options.find((o) => o.label.toLowerCase() === (value || '').toLowerCase());

  return (
    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>{label}</Text>
      <Pressable
        style={styles.dropdownTrigger}
        onPress={() => setModalVisible(true)}
      >
        <Text style={[styles.dropdownTriggerText, !value && styles.dropdownPlaceholder]}>
          {selected ? selected.label : (value || placeholder)}
        </Text>
        <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable
          style={styles.dropdownModalOverlay}
          onPress={() => setModalVisible(false)}
        >
          <View style={styles.dropdownModalSheet}>
            <View style={styles.dropdownModalHeader}>
              <Text style={styles.dropdownModalTitle}>{label}</Text>
              <Pressable onPress={() => setModalVisible(false)} style={styles.dropdownCloseBtn}>
                <Ionicons name="close" size={22} color={Colors.text} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 350 }} bounces={false} keyboardShouldPersistTaps="handled">
              {options.map((opt) => {
                const isSelected =
                  opt.value.toLowerCase() === (value || '').toLowerCase() ||
                  opt.label.toLowerCase() === (value || '').toLowerCase();
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.dropdownOptionItem, isSelected && styles.dropdownOptionItemActive]}
                    onPress={() => {
                      onSelect(opt.value);
                      setModalVisible(false);
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, isSelected && styles.dropdownOptionTextActive]}>
                      {opt.label}
                    </Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function FormField({ label, value, onChange, placeholder, multiline = false, editable = true, keyboardType }: any) {
  return (
    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={[
          styles.formInput,
          multiline && { height: 70, textAlignVertical: 'top' },
          !editable && { backgroundColor: '#F1F5F9', color: '#64748B', borderColor: '#E2E8F0' }
        ]}
        value={value ? String(value) : ''}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={Colors.textLight}
        multiline={multiline}
        editable={editable}
        keyboardType={keyboardType}
      />
    </View>
  );
}

function getStatusBadgeStyle(status: string) {
  switch (status) {
    case 'Approved':
      return { backgroundColor: '#10B981' };
    case 'Pending_Review':
      return { backgroundColor: '#F59E0B' };
    case 'Reverted':
      return { backgroundColor: '#E11D48' };
    default:
      return { backgroundColor: '#64748B' };
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 56 : (StatusBar.currentHeight ? StatusBar.currentHeight + 14 : 40),
    paddingBottom: Spacing.md + 2,
    gap: 12,
  },
  backBtn: {
    padding: Spacing.xs,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  headerSubTitle: {
    color: '#94A3B8',
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  statusTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  statusTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  revertBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    padding: Spacing.md,
    gap: Spacing.sm,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  revertBannerTitle: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    color: '#BE123C',
  },
  revertBannerText: {
    fontSize: FontSize.xs,
    color: '#9F1239',
    marginTop: 2,
    lineHeight: 16,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.md,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: Colors.primary,
  },
  tabText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  tabTextActive: {
    color: Colors.primary,
  },
  centerView: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 60,
    gap: Spacing.md,
  },
  mutedText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    lineHeight: 16,
  },
  contentScroll: {
    flex: 1,
  },
  tabContent: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.sm,
  },
  sectionCardTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    color: Colors.text,
    marginBottom: Spacing.xs,
  },
  sectionHeaderTitle: {
    fontSize: FontSize.sm,
    fontWeight: '800',
    color: Colors.text,
    marginTop: Spacing.sm,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  formGroup: {
    marginBottom: Spacing.sm,
  },
  formLabel: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.textMuted,
    marginBottom: 4,
  },
  formInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    fontSize: FontSize.sm,
    color: Colors.text,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  dropdownTriggerText: {
    fontSize: FontSize.sm,
    color: Colors.text,
    fontWeight: '600',
    flex: 1,
  },
  dropdownPlaceholder: {
    color: Colors.textLight,
    fontWeight: 'normal',
  },
  dropdownModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  dropdownModalSheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    maxHeight: 480,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 10,
  },
  dropdownModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: '#F8FAFC',
  },
  dropdownModalTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    color: Colors.text,
  },
  dropdownCloseBtn: {
    padding: 4,
  },
  dropdownOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownOptionItemActive: {
    backgroundColor: Colors.primaryLight,
  },
  dropdownOptionText: {
    fontSize: FontSize.sm,
    color: Colors.text,
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: Colors.primary,
    fontWeight: '800',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: BorderRadius.lg,
    marginTop: Spacing.sm,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  compiledCard: {
    backgroundColor: '#0F172A',
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  pdfIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  compiledTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  compiledDesc: {
    fontSize: FontSize.xs,
    color: '#94A3B8',
    marginTop: 2,
  },
  compiledBtnRow: {
    marginTop: 14,
    gap: 8,
  },
  compileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
  },
  compileBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  pdfActionSubRow: {
    flexDirection: 'row',
    gap: 8,
  },
  viewPdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  viewPdfBtnText: {
    color: Colors.primary,
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  downloadPdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0284C7',
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
  },
  downloadPdfBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  docSlotCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  docSlotCardUploaded: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  docSlotLabel: {
    fontSize: FontSize.sm,
    fontWeight: '800',
    color: Colors.text,
  },
  docSlotDesc: {
    fontSize: FontSize.xs - 1,
    color: Colors.textMuted,
    marginTop: 2,
  },
  uploadedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  previewSmallBtn: {
    backgroundColor: '#E0F2FE',
    padding: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  docUploadedName: {
    fontSize: FontSize.xs - 1,
    color: '#047857',
    fontWeight: '700',
  },
  uploadSlotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
  },
  uploadSlotBtnPrimary: {
    backgroundColor: Colors.primary,
  },
  uploadSlotBtnSuccess: {
    backgroundColor: '#059669',
  },
  uploadSlotBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  submitManagerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0284C7',
    paddingVertical: 14,
    borderRadius: BorderRadius.lg,
  },
  submitManagerBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  helperNotice: {
    fontSize: FontSize.xs - 1,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginTop: 8,
  },
  warningBoxText: {
    fontSize: FontSize.xs,
    color: '#B45309',
    fontWeight: '600',
  },
  approveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
  },
  approveBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  revertBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E11D48',
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
  },
  revertBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  issuePolicyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    paddingVertical: 14,
    borderRadius: BorderRadius.lg,
    marginTop: Spacing.sm,
  },
  issuePolicyBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  revertModalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  revertModalTitle: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    color: Colors.text,
  },
  revertInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    height: 90,
    textAlignVertical: 'top',
    fontSize: FontSize.sm,
    color: Colors.text,
    marginTop: 4,
  },
  cancelModalBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cancelModalBtnText: {
    color: Colors.textMuted,
    fontWeight: '700',
    fontSize: FontSize.sm,
  },
  confirmRevertBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: '#E11D48',
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  confirmRevertBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: FontSize.sm,
  },
  conditionalCreditCard: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginTop: Spacing.xs,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  conditionalCreditHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  conditionalCreditTitle: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    color: '#6D28D9',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  conditionalUploadCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    gap: 8,
    marginTop: 4,
  },
  conditionalUploadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  conditionalUploadTitle: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.text,
    flex: 1,
  },
  badgeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  badgeSuccessText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  uploadDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
  },
  uploadDocBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.primary,
  },
  uploadedDocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  uploadedDocName: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.text,
    flex: 1,
  },
  editableMsgCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    gap: 8,
    marginTop: 8,
  },
  editableMsgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3E8FF',
    paddingBottom: 6,
  },
  editableMsgTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  editableMsgTitle: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: '#581C87',
  },
  editableMsgSubtitle: {
    fontSize: 10,
    fontWeight: '600',
    color: '#9333EA',
  },
  templateTabsScroll: {
    paddingVertical: 6,
    gap: 6,
  },
  templateTabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  templateTabChipActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  templateTabChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B21A8',
  },
  templateTabChipTextActive: {
    color: '#FFFFFF',
  },
  activeTemplateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: BorderRadius.sm,
    padding: 8,
    gap: 8,
  },
  activeTemplateTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#581C87',
  },
  activeTemplateDesc: {
    fontSize: 10,
    color: '#7E22CE',
    marginTop: 2,
  },
  quickInputsGrid: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: BorderRadius.sm,
    padding: 8,
    gap: 8,
  },
  quickInputsHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6B21A8',
  },
  combinedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  combinedMiniBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#EDE9FE',
  },
  combinedMiniBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
  },
  combinedChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  combinedCheckChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  combinedCheckChipActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  combinedCheckChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5B21B6',
  },
  combinedCheckChipTextActive: {
    color: '#FFFFFF',
  },
  quickInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickInputField: {
    flex: 1,
  },
  quickInputLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6B21A8',
    marginBottom: 4,
  },
  quickInputText: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8B4FE',
    borderRadius: 6,
    height: 38,
    paddingHorizontal: 8,
    fontSize: 12,
    color: Colors.text,
  },
  editableMsgActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyMsgBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  copyMsgBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  sendWhatsAppBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#059669',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  sendWhatsAppBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  editableMsgInput: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    fontSize: FontSize.xs,
    color: Colors.text,
    minHeight: 110,
    lineHeight: 18,
  },
  msgFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  editableMsgHelp: {
    fontSize: 10,
    color: Colors.textMuted,
    flex: 1,
  },
  resetMsgText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#7C3AED',
    textDecorationLine: 'underline',
  },
});
