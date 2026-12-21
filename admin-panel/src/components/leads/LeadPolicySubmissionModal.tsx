"use client"

import React, { useState, useEffect, useRef } from 'react'
import {
  FileText, UploadCloud, Upload, CheckCircle2, AlertCircle, Eye, Download,
  Send, Trash2, RefreshCw, X, Copy, Check, MessageSquare, Shield,
  Car, User, Phone, Calendar, ArrowRight, Sparkles, ExternalLink,
  ShieldCheck, Wrench, Truck, CreditCard, Banknote
} from 'lucide-react'
import { fetchApi } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import {
  POLICY_TYPES,
  DEFAULT_POLICY_TYPE,
  FUEL_TYPES,
  VEHICLE_CLASSES,
  VEHICLE_SUBS,
  vehicleSubLabel,
  isManualRate,
  rateLabel,
  CUSTOMER_CATEGORIES,
  GCV_HEAVY,
  isGoodsSub,
  VEHICLE_TYPE_COMBINED,
  normalizePolicyType,
  gvwClassOf,
  buildVehicleType,
  deriveVehicleSteps,
  needsGujaratPermit as needsGujaratPermitFor,
  needsCfAndNationalPermit,
  needsNationalPermit as needsNationalPermitFor,
  showsNcbAndInspection,
  NCB_STATUSES,
  NCB_WITH,
  NCB_WITHOUT,
  NCB_REASONS,
  normalizeNcbStatus,
  INSPECTION_NA,
  INSPECTION_OPTIONS,
  normalizeInspectionStatus,
  RATE_TYPES,
  showsRateType,
  BODY_TYPES,
  computeBaki,
  POLICY_DOCUMENT_SLOTS,
  NCB_DOC_SLOT,
  documentSlotsFor,
} from '@/lib/policy-form-options'

interface DocumentEntry {
  id: string
  category: string
  categoryLabel: string
  fileName: string
  filePath: string
  fileSize: number
  fileType: string
  uploadedAt: string
}

interface LeadPolicySubmissionProps {
  leadId: string
  lead: any
  onClose?: () => void
  onUpdated?: () => void
}

// Document slots (order + compulsory flags) come from policy-form-options — same as mobile.
export const REQUIRED_DOCUMENTS = [...POLICY_DOCUMENT_SLOTS, NCB_DOC_SLOT]

// Labels for older upload categories that are no longer slots
const LEGACY_DOC_LABELS: Record<string, string> = {
  IMP_DATE_SS: 'IMP Date Message Screenshot',
  NO_JACK_COVER_SS: 'No Jack Cover Screenshot',
  NO_TOWING_SS: 'No Towing Screenshot',
  BODY_TYPE_SS: 'Body Type Mismatch Screenshot',
  CHEQUE_SS: 'Customer Cheque Screenshot',
  AMOUNT_DUE_DATE_SS: 'Amount & Due Date Confirmation Screenshot',
}

export const docCategoryLabel = (category: string): string =>
  REQUIRED_DOCUMENTS.find(d => d.key === category)?.label || LEGACY_DOC_LABELS[category] || category

export const CHEQUE_PAYMENT_MODES = ['customer_cheque', 'cheque_torque_ac'] as const
export const CREDIT_PAYMENT_MODES = ['credit', 'staff_salary', 'policy_api_ne_payment_levu', 'link_ready_rakhvi'] as const

export const isCreditPaymentMode = (mode: unknown): boolean =>
  (CREDIT_PAYMENT_MODES as readonly string[]).includes(String(mode ?? '').toLowerCase())
export const isChequePaymentMode = (mode: unknown): boolean =>
  (CHEQUE_PAYMENT_MODES as readonly string[]).includes(String(mode ?? '').toLowerCase())
/** Credit-type modes and Cheque to Torque show the Note / Received / Baki / Due Date box. */
export const showsReceivedBaki = (mode: unknown): boolean =>
  isCreditPaymentMode(mode) || String(mode ?? '').toLowerCase() === 'cheque_torque_ac'

const toAmount = (v: unknown): number => Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0
/** Received entered and larger than Rs from Customer. */
function receivedTooHigh(fd: { rsFromCustomer?: unknown; receivedAmount?: unknown }): boolean {
  return String(fd.receivedAmount ?? '').trim() !== '' && toAmount(fd.receivedAmount) > toAmount(fd.rsFromCustomer)
}

export const VEHICLE_TYPE_OPTIONS = VEHICLE_TYPE_COMBINED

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
] as const

export const POLICY_TYPE_OPTIONS = POLICY_TYPES

/** Payment mode label without the leading "N. " number. */
export function paymentModeLabel(mode: unknown): string {
  const opt = PAYMENT_MODE_OPTIONS.find(o => o.value === String(mode ?? '').toLowerCase())
  return opt ? opt.label.replace(/^\d+\.\s*/, '') : String(mode ?? '')
}

function splitClientName(name: unknown): { first: string; rest: string } {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  return { first: parts[0] || '', rest: parts.slice(1).join(' ') }
}

function leadCityOf(l: any): string {
  const cf = l?.customFields && typeof l.customFields === 'object' ? l.customFields : {}
  return String(l?.city || cf.city || cf.City || cf.customerCity || '').trim()
}

export function formatToDateMonthYear(dateVal: any): string {
  if (!dateVal) return ''
  const str = String(dateVal).trim()
  if (!str || str === 'N/A' || str === 'NA') return ''

  // Pure DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0')
    const mm = dmyMatch[2].padStart(2, '0')
    const yyyy = dmyMatch[3]
    return `${dd}/${mm}/${yyyy}`
  }

  // Pure YYYY-MM-DD
  const pureYmdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/)
  if (pureYmdMatch) {
    const yyyy = pureYmdMatch[1]
    const mm = pureYmdMatch[2].padStart(2, '0')
    const dd = pureYmdMatch[3].padStart(2, '0')
    return `${dd}/${mm}/${yyyy}`
  }

  // Parse as Date with IST (Asia/Kolkata) timezone
  const d = new Date(dateVal)
  if (!isNaN(d.getTime())) {
    let ms = d.getTime()
    const utcHours = d.getUTCHours()
    const utcMinutes = d.getUTCMinutes()
    if (utcHours === 18 && utcMinutes >= 28 && utcMinutes <= 30) {
      ms += (30 - utcMinutes) * 60 * 1000 + 1000
    }
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(ms))
  }

  return str
}

export function getDefaultCreditPaymentMsg(customerName?: string, vehicleNo?: string, amount?: string, dueDate?: string) {
  const name = customerName?.trim() || 'Customer name'
  const veh = vehicleNo?.trim() ? ` ${vehicleNo.trim()}` : ''
  const amt = amount?.trim() || '48000'
  const date = dueDate?.trim() || '10-11-2025'

  return `${name}
આપની ગાડી${veh} ની વીમા પોલિસી આપ એ અમારી પાસે કરાવેલ છે.
જે ${amt} મા નક્કી કરેલ છે અને ${amt} પેમેન્ટ બાકી રાખેલ છે 

બાકી પેમેન્ટ તારીખ ${date} સુધી માં કરાવી આપવાનું નક્કી થયેલ છે.
પેમેન્ટ કરતી વખતે નક્કી થયેલ રકમથી કઈ પણ ઓછું નહીં કરવામાં આવે જેની ખાસ નોંધ લેશો.
સમયસર પેમેન્ટ કરી સહકાર આપશો એવી આપને વિનંતી છે.`
}

export default function LeadPolicySubmissionModal({ leadId, lead, onClose, onUpdated }: LeadPolicySubmissionProps) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [compiling, setCompiling] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [msgCopied, setMsgCopied] = useState(false)
  const [previewPdfModal, setPreviewPdfModal] = useState(false)
  const [activeTab, setActiveTab] = useState<'form' | 'documents' | 'preview'>('form')

  const [submission, setSubmission] = useState<any>(null)
  const [hpSelection, setHpSelection] = useState<string>('As per RC')
  const [formData, setFormData] = useState<any>({
    policyType: DEFAULT_POLICY_TYPE,
    vehicleType: 'Private Vehicle → LMV',
    vehicleClass: 'Private Vehicle',
    vehicleSub: 'LMV',
    vehicleDescription: '',
    gvw: '',
    gvwClass: '',
    fuelType: '',
    customerType: 'Existing',
    customerCategory: CUSTOMER_CATEGORIES[0],
    policyCount: 1.0,
    regNo: lead?.vehicleNo || '',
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
    ncbStatus: NCB_WITH,
    ncb: 'with ncb',
    ncbReason: '',
    rateType: '',
    bodyType: '',
    paymentNote: '',
    receivedAmount: '',
    bakiAmount: '',
    expDate: lead?.expiryDate ? formatToDateMonthYear(lead.expiryDate) : '',
    mobileNo1: lead?.clientPhone || '',
    mobileNo2: '',
    customerFirstName: splitClientName(lead?.clientName).first,
    customerSurname: splitClientName(lead?.clientName).rest,
    customerCity: leadCityOf(lead),
    creditDueDate: '',
    creditAmount: '',
    staffSalaryUserId: '',
    staffSalaryUserName: '',
    otherPaymentDescription: '',
    hpDetails: 'As per RC',
    dueDate: '',
    inspectionStatus: INSPECTION_NA,
    amountDueDateMsgSS: '',
    creditPaymentMsg: '',
    // 7 Customer Confirmation Template fields
    cfExpiryDate: lead?.fitnessExpiry ? formatToDateMonthYear(lead.fitnessExpiry) : '',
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
  })

  // Full lead record (detail API includes assignee + expiryDate even if the list row didn't)
  const [fullLead, setFullLead] = useState<any>(lead)

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Rate-calculator style Segment → Company → Net / Total → Approved Rate (server-calculated).
  // Percentage / profit / benefit are never read, shown or saved here.
  type RateOption = { id: string; name: string }
  type RateRelation = { companyId: string; categoryId: string | null; status: number }
  const [rateCategories, setRateCategories] = useState<RateOption[]>([])
  const [rateCompanies, setRateCompanies] = useState<RateOption[]>([])
  const [rateRelations, setRateRelations] = useState<RateRelation[]>([])
  const [quoteLoadingKey, setQuoteLoadingKey] = useState('')
  const [quoteResult, setQuoteResult] = useState<{ key: string; found: boolean; remarks: string; rate: string } | null>(null)
  // Inputs of the loaded submission — avoids re-quoting a saved rate on open
  const lastQuoteKeyRef = useRef<string>('')

  useEffect(() => {
    const ts = Date.now()
    const toOptions = (list: unknown): RateOption[] =>
      Array.isArray(list) ? list.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name })) : []
    Promise.all([
      fetchApi(`/api/v1/rates/categories?t=${ts}`).catch(() => []),
      fetchApi(`/api/v1/rates/companies?t=${ts}`).catch(() => []),
      fetchApi(`/api/v1/rates/relationships?t=${ts}`).catch(() => []),
    ]).then(([cats, comps, rels]) => {
      setRateCategories(toOptions(cats))
      setRateCompanies(toOptions(comps))
      setRateRelations(Array.isArray(rels)
        ? rels.map((r: { companyId: string; categoryId?: string | null; status: number | string }) => ({ companyId: r.companyId, categoryId: r.categoryId ?? null, status: Number(r.status) }))
        : [])
    })
  }, [])

  const companiesForSegment = formData.rateCategoryId
    ? rateCompanies.filter(c => rateRelations.some(r => r.status === 1 && r.companyId === c.id && r.categoryId === formData.rateCategoryId))
    : []

  const quoteKey = (fd: Record<string, unknown>): string =>
    !isManualRate(fd?.policyType) && fd?.rateCompanyId && toAmount(fd.netPremium) > 0 && toAmount(fd.totalPremium) > 0
      ? [fd.rateCompanyId, fd.rateCategoryId || '', toAmount(fd.netPremium), toAmount(fd.totalPremium)].join('|')
      : ''

  const currentQuoteKey = quoteKey(formData)
  const quoteLoading = !!currentQuoteKey && quoteLoadingKey === currentQuoteKey
  const quoteNotFound = !!currentQuoteKey && quoteResult?.key === currentQuoteKey && !quoteResult.found
  const quotedRate = currentQuoteKey && quoteResult?.key === currentQuoteKey ? quoteResult.rate : ''
  const quoteRemarks = currentQuoteKey && quoteResult?.key === currentQuoteKey && quoteResult.found ? quoteResult.remarks : ''

  useEffect(() => {
    if (!currentQuoteKey) return
    if (currentQuoteKey === lastQuoteKeyRef.current) return
    lastQuoteKeyRef.current = ''
    let cancelled = false
    const timer = setTimeout(async () => {
      setQuoteLoadingKey(currentQuoteKey)
      try {
        const [companyId, categoryId, netPremium, totalPremium] = currentQuoteKey.split('|')
        const res = await fetchApi('/api/v1/rates/quote', {
          method: 'POST',
          body: JSON.stringify({ companyId, categoryId: categoryId || undefined, netPremium: Number(netPremium), totalPremium: Number(totalPremium) }),
        })
        if (cancelled) return
        const found = !!res?.found
        const rate = found && res?.rate !== null && res?.rate !== undefined ? String(res.rate) : ''
        setQuoteResult({ key: currentQuoteKey, found, remarks: found ? String(res?.remarks || '') : '', rate })
        setFormData((prev: Record<string, unknown>) => ({
          ...prev,
          // A rate typed over the calculated one stays until the company or a premium changes
          rate: prev.rateEdited ? prev.rate : rate,
          rsFromCustomer: String(prev.rsFromCustomer ?? '').trim() === '' && rate ? rate : prev.rsFromCustomer,
        }))
      } catch (err) {
        if (!cancelled) console.error('Failed to calculate approved rate:', err)
      } finally {
        if (!cancelled) setQuoteLoadingKey('')
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [currentQuoteKey])

  // Single combined customer message — each field once, customer full name
  const buildCombinedMessage = (): string => {
    const L = fullLead || lead
    const fullName = [formData.customerFirstName, formData.customerSurname].map((x: string) => (x || '').trim()).filter(Boolean).join(' ')
      || L?.clientName || ''
    const lines: string[] = []
    const add = (label: string, value: unknown) => {
      const v = String(value ?? '').trim()
      if (v) lines.push(`*${label}:* ${v}`)
    }
    add('Customer Name', fullName)
    add('City', formData.customerCity)
    add('Vehicle No', formData.regNo || L?.vehicleNo)
    add('Vehicle Category', formData.vehicleType)
    add('Vehicle Description', formData.vehicleDescription)
    if (showsRateType(formData.vehicleSub)) add('Rate', formData.rateType)
    add('Body Type', formData.bodyType)
    add('Fuel Type', formData.fuelType)
    add('Policy Type', formData.policyType || DEFAULT_POLICY_TYPE)
    if (showsNcbAndInspection(formData.policyType)) {
      add('NCB', formData.ncbStatus)
      if (formData.ncbStatus === NCB_WITHOUT) add('Without NCB Reason', formData.ncbReason)
      add('Inspection', formData.inspectionStatus)
    }
    add('Segment', formData.rateCategoryName)
    add('Insurance Company', formData.rateCompanyName || formData.insCompany)
    if (formData.netPremium) add('Net Premium', `₹${formData.netPremium}`)
    if (formData.totalPremium) add('Total Premium (with GST)', `₹${formData.totalPremium}`)
    add('Policy Expiry Date', formatToDateMonthYear(formData.expDate))
    if (needsCfAndNationalPermit(formData.vehicleClass)) add('CF Expiry Date', formData.cfExpiryDate)
    if (needsGujaratPermitFor(formData.vehicleSub, formData.gvw)) add('Gujarat Permit Expiry Date', formData.gujaratPermitExpiry)
    if (needsNationalPermitFor(formData.vehicleSub, formData.gvw)) add('National Permit Expiry Date', formData.nationalPermitExpiry)
    add('PUC Expiry Date', formData.pucExpiryDate)
    if (formData.rate) add(rateLabel(formData.policyType), `₹${formData.rate}`)
    if (formData.rsFromCustomer) add('Rs from Customer', `₹${formData.rsFromCustomer}`)
    add('Payment Mode', paymentModeLabel(formData.paymentMode))
    if (showsReceivedBaki(formData.paymentMode)) {
      add('Received', formData.receivedAmount ? `₹${formData.receivedAmount}` : '')
      const baki = computeBaki(formData.rsFromCustomer, formData.receivedAmount)
      add('Baki', `₹${baki}`)
      if (baki > 0) add('Due Date', formData.creditDueDate)
    }
    return lines.join('\n')
  }

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(buildCombinedMessage())
    setMsgCopied(true)
    setTimeout(() => setMsgCopied(false), 2000)
  }

  // Load current submission state
  const loadSubmission = async () => {
    setLoading(true)
    try {
      const [res, leadRes] = await Promise.all([
        fetchApi(`/api/v1/leads/${leadId}/policy-submission`),
        fetchApi(`/api/v1/leads/${leadId}`).catch(() => null),
      ])
      const L = { ...(lead || {}), ...(leadRes?.data || {}) }
      setFullLead(L)
      const nameParts = splitClientName(L?.clientName)
      const leadExp = L?.expiryDate ? formatToDateMonthYear(L.expiryDate) : ''
      const assigneeName = L?.assignee?.fullName || ''
      // Prefill blanks from the lead (new submission or draft without these values)
      setFormData((prev: any) => ({
        ...prev,
        expDate: prev.expDate || leadExp,
        customerFirstName: prev.customerFirstName || nameParts.first,
        customerSurname: prev.customerSurname || nameParts.rest,
        customerCity: prev.customerCity || leadCityOf(L),
        staffSalaryUserId: L?.assignedTo || prev.staffSalaryUserId || '',
        staffSalaryUserName: assigneeName || prev.staffSalaryUserName || '',
      }))
      if (res?.submission) {
        setSubmission(res.submission)
        if (res.submission.formData) {
          const loadedHp = res.submission.formData.hpDetails || ''
          const hpType = (!loadedHp || loadedHp.toLowerCase() === 'as per rc')
            ? 'As per RC'
            : (loadedHp.toUpperCase() === 'NO HP' || loadedHp.toLowerCase() === 'no hp' ? 'NO HP' : 'Other')
          setHpSelection(hpType)
          const fd = res.submission.formData
          const steps = deriveVehicleSteps(fd.vehicleType, fd.gvw, fd)
          const loadedVehicleType = buildVehicleType(steps) || fd.vehicleType || 'Private Vehicle → LMV'
          const isCredit = isCreditPaymentMode(fd.paymentMode)
          if (fd.rate && !fd.rateEdited) lastQuoteKeyRef.current = quoteKey(fd)
          setFormData((prev: any) => ({
            ...prev,
            ...fd,
            policyType: normalizePolicyType(fd.policyType),
            vehicleType: loadedVehicleType,
            vehicleClass: steps.vehicleClass,
            vehicleSub: steps.vehicleSub,
            gvw: steps.gvw,
            gvwClass: steps.vehicleSub === GCV_HEAVY ? (gvwClassOf(steps.gvw)?.cls || '') : '',
            customerFirstName: fd.customerFirstName || nameParts.first,
            customerSurname: fd.customerSurname || nameParts.rest,
            customerCity: fd.customerCity || leadCityOf(L),
            // Migrate older credit keys (dueDate / dueAmount) into creditDueDate / creditAmount
            creditDueDate: formatToDateMonthYear(fd.creditDueDate || (isCredit ? fd.dueDate : '')) || '',
            creditAmount: fd.creditAmount || (isCredit ? (fd.dueAmount || '') : ''),
            otherPaymentDescription: fd.otherPaymentDescription || (fd.paymentMode === 'other' ? (fd.paymentNote || '') : ''),
            paymentNote: fd.paymentMode === 'other' ? '' : (fd.paymentNote || ''),
            // Older credit entries had only creditAmount — derive Received from Rs from Customer − credit
            receivedAmount: fd.receivedAmount !== undefined && fd.receivedAmount !== null
              ? String(fd.receivedAmount)
              : ((fd.creditAmount || fd.dueAmount) && fd.rsFromCustomer
                ? String(Math.max(0, (Number(String(fd.rsFromCustomer).replace(/[^0-9.]/g, '')) || 0) - (Number(String(fd.creditAmount || fd.dueAmount).replace(/[^0-9.]/g, '')) || 0)))
                : ''),
            ncbStatus: showsNcbAndInspection(normalizePolicyType(fd.policyType)) ? normalizeNcbStatus(fd.ncbStatus, fd.ncb) : '',
            ncbReason: fd.ncbReason || '',
            rateType: showsRateType(steps.vehicleSub) ? (fd.rateType || '') : '',
            bodyType: fd.bodyType || '',
            staffSalaryUserId: L?.assignedTo || fd.staffSalaryUserId || '',
            staffSalaryUserName: assigneeName || fd.staffSalaryUserName || '',
            fuelType: fd.fuelType || '',
            policyCount: res.submission.formData.policyCount !== undefined ? Number(res.submission.formData.policyCount) : 1.0,
            hpDetails: loadedHp || 'As per RC',
            dueDate: formatToDateMonthYear(res.submission.formData.dueDate) || '',
            inspectionStatus: normalizeInspectionStatus(fd.inspectionStatus),
            expDate: formatToDateMonthYear(fd.expDate) || leadExp,
            regNo: res.submission.formData.regNo || lead?.vehicleNo || '',
            mobileNo1: res.submission.formData.mobileNo1 || lead?.clientPhone || '',
            cfExpiryDate: res.submission.formData.cfExpiryDate || (lead?.fitnessExpiry ? formatToDateMonthYear(lead.fitnessExpiry) : ''),
            gujaratPermitExpiry: fd.gujaratPermitExpiry || fd.gujaratPermitExpiryDate || '',
            nationalPermitExpiry: fd.nationalPermitExpiry || fd.nationalPermitExpiryDate || '',
            pucExpiryDate: res.submission.formData.pucExpiryDate || '',
            pypCompany: res.submission.formData.pypCompany || lead?.previousPolicyCompany || '',
            bodyTypeRc: res.submission.formData.bodyTypeRc || '',
            bodyTypeActual: res.submission.formData.bodyTypeActual || '',
            bankName: res.submission.formData.bankName || '',
            chequeDepositDate: res.submission.formData.chequeDepositDate || '',
            depositAmount: res.submission.formData.depositAmount || '10,000',
            discountRs: res.submission.formData.discountRs || '',
            totalReturnAmount: res.submission.formData.totalReturnAmount || '',
            dueAmount: res.submission.formData.dueAmount || '',
            insCompany: res.submission.formData.insCompany || lead?.provider || '',
          }))
        }
      }
    } catch (err) {
      console.error('Failed to load submission:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSubmission()
  }, [leadId])

  // Payload sent to the API — keeps legacy permit keys in sync for older readers/templates
  const buildSavePayload = () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { gcvType: _legacyGcvType, chequeNo: _legacyChequeNo, ...rest } = formData
    const hasBox = showsReceivedBaki(formData.paymentMode)
    const isStaff = formData.paymentMode === 'staff_salary'
    const baki = hasBox ? computeBaki(formData.rsFromCustomer, formData.receivedAmount) : 0
    const showNcb = showsNcbAndInspection(formData.policyType)
    const ncbStatus = showNcb ? (formData.ncbStatus || '') : ''
    const showNp = needsNationalPermitFor(formData.vehicleSub, formData.gvw)
    return {
      ...rest,
      vehicleType: buildVehicleType(formData) || formData.vehicleType,
      gvw: isGoodsSub(formData.vehicleSub) ? formData.gvw : '',
      gvwClass: formData.vehicleSub === GCV_HEAVY ? (gvwClassOf(formData.gvw)?.cls || '') : '',
      gujaratPermitExpiryDate: formData.gujaratPermitExpiry || '',
      nationalPermitExpiry: showNp ? (formData.nationalPermitExpiry || '') : '',
      nationalPermitExpiryDate: showNp ? (formData.nationalPermitExpiry || '') : '',
      rateType: showsRateType(formData.vehicleSub) ? (formData.rateType || '') : '',
      ncbStatus,
      ncb: ncbStatus ? ncbStatus.toLowerCase() : '',
      ncbReason: ncbStatus === NCB_WITHOUT ? (formData.ncbReason || '') : '',
      inspectionStatus: showNcb ? (formData.inspectionStatus || INSPECTION_NA) : INSPECTION_NA,
      paymentNote: hasBox ? (formData.paymentNote || '') : '',
      receivedAmount: hasBox ? (formData.receivedAmount || '') : '',
      bakiAmount: hasBox ? String(baki) : '',
      creditDueDate: hasBox && baki > 0 ? (formData.creditDueDate || '') : '',
      // server uses creditAmount for approval / upaad
      creditAmount: hasBox ? String(baki) : '',
      // keep legacy readers (manager view / older apps) in sync
      dueDate: hasBox && baki > 0 ? (formData.creditDueDate || '') : (hasBox ? '' : (formData.dueDate || '')),
      staffSalaryUserId: isStaff ? (formData.staffSalaryUserId || '') : '',
      staffSalaryUserName: isStaff ? (formData.staffSalaryUserName || '') : '',
      otherPaymentDescription: formData.paymentMode === 'other' ? (formData.otherPaymentDescription || '') : '',
      combinedMessage: buildCombinedMessage(),
    }
  }

  // Items that must be filled before sending to the manager (drafts are never blocked)
  const getMissingForSubmit = (): string[] => {
    const missing: string[] = []
    if (isGoodsSub(formData.vehicleSub) && !gvwClassOf(formData.gvw)) missing.push('GVW (kg) for goods vehicle')
    if (showsReceivedBaki(formData.paymentMode)) {
      if (receivedTooHigh(formData)) missing.push("Received can't be more than Rs from Customer")
      if (computeBaki(formData.rsFromCustomer, formData.receivedAmount) > 0 && !String(formData.creditDueDate || '').trim()) missing.push('Due Date (Baki is pending)')
      if (formData.paymentMode === 'staff_salary' && !formData.staffSalaryUserId) missing.push('Employee (lead has no assigned salesperson)')
    }
    if (showsNcbAndInspection(formData.policyType) && formData.ncbStatus === NCB_WITHOUT && !formData.ncbReason) {
      missing.push('Without NCB reason')
    }
    for (const slot of documentSlotsFor(showsNcbAndInspection(formData.policyType) ? formData.ncbStatus : '')) {
      if (slot.required && getCategoryDocs(slot.key).length === 0) missing.push(`${slot.label} (upload in Documents tab)`)
    }
    return missing
  }

  // Save Form Draft
  const handleSaveDraft = async (silent = false): Promise<boolean> => {
    setSaving(true)
    try {
      const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission`, {
        method: 'POST',
        body: JSON.stringify({ formData: buildSavePayload() })
      })
      if (res?.submission) {
        setSubmission(res.submission)
      }
      if (!silent) alert('Policy details draft saved successfully!')
      if (onUpdated) onUpdated()
      return true
    } catch (err: any) {
      alert(err.message || 'Failed to save draft')
      return false
    } finally {
      setSaving(false)
    }
  }

  // Form tab "Continue": save the draft, then go to Documents
  const handleContinue = async () => {
    if (await handleSaveDraft(true)) setActiveTab('documents')
  }

  // Handle Document Upload
  const handleUploadFile = async (category: string, file: File) => {
    setUploadingCategory(category)
    try {
      const ext = file.name.split('.').pop() || 'jpg'
      const safeBaseName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_')
      const fileName = `${category.toLowerCase()}_${Date.now()}_${safeBaseName}.${ext}`
      const storagePath = `lead-documents/${leadId}/${fileName}`

      // 1. Direct Supabase Storage Upload
      const { data: uploadData, error: uploadErr } = await supabase.storage
        .from('documents')
        .upload(storagePath, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: true
        })

      if (!uploadErr && uploadData) {
        const { data: { publicUrl } } = supabase.storage
          .from('documents')
          .getPublicUrl(storagePath)

        const docEntry = {
          id: `doc_${Date.now()}`,
          category,
          categoryLabel: docCategoryLabel(category),
          fileName: file.name,
          savedFileName: fileName,
          filePath: publicUrl,
          storagePath,
          fileSize: file.size,
          fileType: file.type,
          uploadedAt: new Date().toISOString()
        }

        // Save doc entry via policy-submission endpoint
        const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission`, {
          method: 'POST',
          body: JSON.stringify({ document: docEntry })
        })

        if (res?.submission) {
          setSubmission(res.submission)
        }
        if (onUpdated) onUpdated()
        return
      }

      // 2. Fallback to server route
      const form = new FormData()
      form.append('file', file)
      form.append('category', category)

      const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission/upload`, {
        method: 'POST',
        body: form
      })
      if (res?.submission) {
        setSubmission(res.submission)
      }
      if (onUpdated) onUpdated()
    } catch (err: any) {
      console.error('[Upload error]', err)
      alert(err.message || 'Failed to upload document')
    } finally {
      setUploadingCategory(null)
    }
  }

  // Handle Document Delete
  const handleDeleteDoc = async (docId: string, category: string) => {
    if (!confirm('Are you sure you want to remove this document?')) return
    try {
      const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission/upload?docId=${docId}&category=${category}`, {
        method: 'DELETE'
      })
      if (res?.submission) {
        setSubmission(res.submission)
      }
    } catch (err: any) {
      alert(err.message || 'Failed to delete document')
    }
  }

  // Convert to Single PDF
  const handleCompilePdf = async () => {
    setCompiling(true)
    try {
      // First save draft formData
      await fetchApi(`/api/v1/leads/${leadId}/policy-submission`, {
        method: 'POST',
        body: JSON.stringify({ formData: buildSavePayload() })
      })

      // Then trigger compile
      const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission/compile-pdf`, {
        method: 'POST'
      })

      if (res?.submission) {
        setSubmission(res.submission)
      }
      if (res?.skipped?.length) alert(`These files could not be read and are not in the PDF:\n\n• ${res.skipped.join('\n• ')}\n\nPlease upload them again as a JPG photo or a PDF without a password.`)
      alert(res?.submission?.companyPdfUrl || res?.companyPdfUrl
        ? 'Two PDFs are ready: Company PDF (to send to the insurance company) and Full PDF (internal, all documents).'
        : 'Full PDF (internal) is ready. No company documents (RC, Quotation, PYP, PAN, Aadhaar, GST, Cheque, Inspection) were uploaded, so there is no Company PDF.')
      if (onUpdated) onUpdated()
    } catch (err: any) {
      alert(err.message || 'Failed to merge documents into single PDF')
    } finally {
      setCompiling(false)
    }
  }

  // Submit to Manager
  const handleSubmitToManager = async () => {
    if (!submission?.compiledPdfUrl) {
      alert('Please click "Create PDFs" first to combine the uploaded files before sending to your Manager.')
      return
    }

    const missing = getMissingForSubmit()
    if (missing.length > 0) {
      alert(`Please complete these before sending to the Manager:\n\n• ${missing.join('\n• ')}`)
      return
    }

    if (!confirm('Are you sure you want to submit this policy document bundle to your Manager for review?')) return

    setSubmitting(true)
    try {
      // Persist the latest form values before submitting
      await fetchApi(`/api/v1/leads/${leadId}/policy-submission`, {
        method: 'POST',
        body: JSON.stringify({ formData: buildSavePayload() })
      })
      const res = await fetchApi(`/api/v1/leads/${leadId}/policy-submission/submit`, {
        method: 'POST'
      })
      if (res?.submission) {
        setSubmission(res.submission)
      }
      alert('Policy submission sent to Manager! You will be notified once reviewed.')
      if (onUpdated) onUpdated()
    } catch (err: any) {
      alert(err.message || 'Failed to submit to Manager')
    } finally {
      setSubmitting(false)
    }
  }

  // Generate copyable text format
  const generateFormattedText = () => {
    const L = fullLead || lead
    const customerName = [formData.customerFirstName, formData.customerSurname].map((x: string) => (x || '').trim()).filter(Boolean).join(' ') || L?.clientName || ''
    const showNcb = showsNcbAndInspection(formData.policyType)

    const lines: string[] = [
      `*Customer Name:* ${customerName}`,
      `*City:* ${formData.customerCity || ''}`,
      `*Policy Type:* ${formData.policyType || DEFAULT_POLICY_TYPE}`,
      `*Vehicle Category:* ${formData.vehicleType || ''}`,
    ]
    if (String(formData.vehicleDescription || '').trim()) lines.push(`*Vehicle Description:* ${formData.vehicleDescription}`)
    if (showsRateType(formData.vehicleSub)) lines.push(`*Rate:* ${formData.rateType || ''}`)
    lines.push(
      `*Body Type:* ${formData.bodyType || ''}`,
      `*Fuel Type:* ${formData.fuelType || ''}`,
    )
    if (needsCfAndNationalPermit(formData.vehicleClass)) lines.push(`*CF Expiry Date:* ${formData.cfExpiryDate || ''}`)
    if (needsGujaratPermitFor(formData.vehicleSub, formData.gvw)) lines.push(`*Gujarat Permit Expiry Date:* ${formData.gujaratPermitExpiry || ''}`)
    if (needsNationalPermitFor(formData.vehicleSub, formData.gvw)) lines.push(`*National Permit Expiry Date:* ${formData.nationalPermitExpiry || ''}`)
    lines.push(
      `*PUC Expiry Date:* ${formData.pucExpiryDate || ''}`,
      `*Customer Type:* ${formData.customerType || 'Existing'}`,
      `*Customer Category:* ${formData.customerCategory || ''}`,
      `*Policy Count:* ${formData.policyCount ?? 1.0}`,
      `*Reg No:* ${formData.regNo || L?.vehicleNo || ''}`,
      `*Segment:* ${formData.rateCategoryName || ''}`,
      `*Insurance Company:* ${formData.rateCompanyName || formData.insCompany || ''}`,
      `*Net Premium (₹):* ${formData.netPremium || ''}`,
      `*Total Premium with GST (₹):* ${formData.totalPremium || ''}`,
      `*${rateLabel(formData.policyType)}:* ${formData.rate || ''}`,
      `*Rs from Customer (₹):* ${formData.rsFromCustomer || ''}`,
      `*Rate Confirmation SS:* ${formData.rateConfirmationSS || 'YES'}`,
      `*Other Works:* ${formData.otherWorks || ''}`,
      `*Payment mode*:- ${paymentModeLabel(formData.paymentMode || 'cash')}`,
    )
    if (showsReceivedBaki(formData.paymentMode)) {
      const baki = computeBaki(formData.rsFromCustomer, formData.receivedAmount)
      if (formData.paymentNote) lines.push(`*Note:* ${formData.paymentNote}`)
      lines.push(`*Received (₹):* ${formData.receivedAmount || ''}`, `*Baki (₹):* ${baki}`)
      if (baki > 0) lines.push(`*Due Date:* ${formData.creditDueDate || ''}`)
    }
    if (formData.paymentMode === 'staff_salary') lines.push(`*Upaad Employee:* ${formData.staffSalaryUserName || ''}`)
    if (formData.paymentMode === 'other') lines.push(`*Payment Description:* ${formData.otherPaymentDescription || ''}`)
    if (showNcb) {
      lines.push(`*NCB:* ${formData.ncbStatus || ''}`)
      if (formData.ncbStatus === NCB_WITHOUT) lines.push(`*Without NCB Reason:* ${formData.ncbReason || ''}`)
    }
    lines.push(
      `*Policy Expiry Date:* ${formatToDateMonthYear(formData.expDate)}`,
      `*Mobile No. 1:* ${formData.mobileNo1 || L?.clientPhone || ''}`,
      `*Mobile No. 2:* ${formData.mobileNo2 || ''}`,
      `*HP Details*:- ${formData.hpDetails || 'As per RC'}`,
    )
    if (showNcb) lines.push(`*Inspection status:* ${formData.inspectionStatus || INSPECTION_NA}`)
    lines.push(`*Description:* ${formData.description || ''}`)
    return lines.join('\n')
  }

  const handleCopyText = () => {
    const text = generateFormattedText()
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const getDoc = (category: string) => {
    return (submission?.documents || []).find((d: any) => d.category === category)
  }

  const getCategoryDocs = (category: string) => {
    return (submission?.documents || []).filter((d: any) => d.category === category)
  }

  // Vehicle category dependent selects — keeps combined vehicleType + gvwClass in sync
  const updateVehicleSteps = (patch: Record<string, string>) => {
    setFormData((prev: Record<string, string>) => {
      const next = { ...prev, ...patch }
      const info = next.vehicleSub === GCV_HEAVY ? gvwClassOf(next.gvw) : null
      return {
        ...next,
        rateType: showsRateType(next.vehicleSub) ? next.rateType : '',
        gvwClass: info?.cls || '',
        vehicleType: buildVehicleType(next),
      }
    })
  }
  const gvwInfo = formData.vehicleSub === GCV_HEAVY ? gvwClassOf(formData.gvw) : null
  const needsGujaratPermit = needsGujaratPermitFor(formData.vehicleSub, formData.gvw)
  const showCf = needsCfAndNationalPermit(formData.vehicleClass)
  const showNationalPermit = needsNationalPermitFor(formData.vehicleSub, formData.gvw)
  const showRateType = showsRateType(formData.vehicleSub)
  const showNcbInspection = showsNcbAndInspection(formData.policyType)
  const isCreditMode = isCreditPaymentMode(formData.paymentMode)
  const isChequeMode = isChequePaymentMode(formData.paymentMode)
  const showAmountBox = showsReceivedBaki(formData.paymentMode)
  const bakiNow = computeBaki(formData.rsFromCustomer, formData.receivedAmount)
  const receivedError = showAmountBox && receivedTooHigh(formData)
  const inspectionActive = showNcbInspection && (formData.inspectionStatus || INSPECTION_NA) !== INSPECTION_NA
  const inputCls = 'w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500'

  const renderDateField = (label: string, key: string) => (
    <div>
      <label className="text-[11px] font-bold text-slate-600 block mb-1">{label}</label>
      <div className="relative flex items-center">
        <input
          type="text"
          placeholder="DD/MM/YYYY"
          value={formData[key] || ''}
          onChange={e => setFormData((prev: Record<string, unknown>) => ({ ...prev, [key]: e.target.value }))}
          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 pr-10"
        />
        <input
          type="date"
          title="Pick Date"
          className="absolute right-2 w-6 h-6 opacity-40 hover:opacity-100 cursor-pointer bg-transparent border-none text-transparent"
          onChange={e => {
            const val = e.target.value
            if (val) {
              const [y, m, d] = val.split('-')
              setFormData((prev: Record<string, unknown>) => ({ ...prev, [key]: `${d}/${m}/${y}` }))
            }
          }}
        />
      </div>
    </div>
  )

  const uniqueUploadedCategories = new Set((submission?.documents || []).map((d: any) => d.category))
  const uploadedCount = uniqueUploadedCategories.size
  const docSlots = documentSlotsFor(showNcbInspection ? formData.ncbStatus : '')
  const requiredSlots = docSlots.filter(d => d.required)
  const requiredUploaded = requiredSlots.filter(d => uniqueUploadedCategories.has(d.key)).length
  const olderCategories = Array.from(uniqueUploadedCategories as Set<string>).filter(c => !docSlots.some(d => d.key === c))
  const status = submission?.status || 'Draft'

  const renderDocCard = (key: string, label: string, required: boolean, highlight: boolean, allowUpload: boolean) => {
    const attachedFiles = getCategoryDocs(key)
    const isUploading = uploadingCategory === key
    return (
      <div
        key={key}
        className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
          attachedFiles.length > 0
            ? 'bg-emerald-50/40 border-emerald-200 shadow-sm'
            : highlight
              ? 'bg-amber-50/70 border-amber-300'
              : required
                ? 'bg-rose-50/30 border-rose-200'
                : 'bg-slate-50/70 border-slate-200/80 hover:border-slate-300'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-xs font-black text-slate-900 truncate flex items-center gap-1.5">
            {label}
            {required && (
              <span className="px-1.5 py-0.5 bg-rose-600 text-white rounded text-[9px] font-black uppercase">Required</span>
            )}
          </h5>
          {attachedFiles.length > 0 ? (
            <span className="px-2 py-0.5 bg-emerald-500 text-white rounded text-[10px] font-black flex items-center gap-1 shrink-0">
              <Check size={11} /> {attachedFiles.length} Attached
            </span>
          ) : (
            <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded text-[10px] font-bold shrink-0">
              Empty
            </span>
          )}
        </div>

        {attachedFiles.length > 0 && (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {attachedFiles.map((attached: any) => (
              <div key={attached.id} className="bg-white p-2 rounded-xl border border-emerald-100 flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5">
                  <FileText size={14} className="text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-800 truncate" title={attached.fileName}>
                      {attached.fileName}
                    </p>
                    <span className="text-[9px] text-slate-400 block leading-tight">
                      {(attached.fileSize / 1024).toFixed(0)} KB • {new Date(attached.uploadedAt).toLocaleTimeString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={attached.filePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer"
                    title="Preview document"
                  >
                    <Eye size={12} />
                  </a>
                  <button
                    onClick={() => handleDeleteDoc(attached.id, key)}
                    className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-md transition-colors cursor-pointer"
                    title="Delete document"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {allowUpload && attachedFiles.length < 15 && (
          <div>
            <input
              type="file"
              accept="image/*,application/pdf"
              ref={el => { fileInputRefs.current[key] = el }}
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) handleUploadFile(key, file)
                e.target.value = ''
              }}
            />
            <button
              onClick={() => fileInputRefs.current[key]?.click()}
              disabled={isUploading}
              className="w-full py-2.5 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 border-dashed rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <RefreshCw size={14} className="animate-spin text-blue-600" />
                  <span>Uploading file...</span>
                </>
              ) : (
                <>
                  <UploadCloud size={15} className="text-blue-600" />
                  <span>{attachedFiles.length > 0 ? 'Upload Additional File' : 'Upload Photo / File'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden border border-slate-100 animate-in zoom-in duration-150">
        
        {/* Modal Header */}
        <div className="p-5 sm:p-6 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 bg-blue-500/20 text-blue-400 rounded-2xl flex items-center justify-center shrink-0 border border-blue-400/20">
              <Shield size={24} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black tracking-tight truncate">
                  Policy Documents & Manager Submission
                </h3>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  status === 'Approved' ? 'bg-emerald-500 text-white' :
                  status === 'Pending_Review' ? 'bg-amber-500 text-white animate-pulse' :
                  status === 'Reverted' ? 'bg-rose-500 text-white' : 'bg-slate-700 text-slate-200'
                }`}>
                  {status === 'Pending_Review' ? 'Pending Manager Review' : status}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Client: <span className="text-slate-100 font-bold">{lead?.clientName}</span> • Vehicle: <span className="text-emerald-400 font-mono font-bold">{lead?.vehicleNo || 'N/A'}</span> • Phone: <span className="text-slate-200">{lead?.clientPhone}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              onClick={handleCopyText}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                copied ? 'bg-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied 25-Field Text!' : 'Copy 25-Field Text'}</span>
            </button>
            {onClose && (
              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            )}
          </div>
        </div>

        {/* REVERTED ALERT BANNER */}
        {status === 'Reverted' && submission?.revertReason && (
          <div className="bg-rose-50 border-b border-rose-200 p-4 px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="text-rose-900 font-bold block text-sm">Manager Reverted This Submission:</strong>
                <p className="text-rose-700 font-medium mt-0.5">"{submission.revertReason}"</p>
                <span className="text-[10px] text-rose-500 font-bold">Please update the required documents, recompile the single PDF, and send again.</span>
              </div>
            </div>
            {lead?.clientPhone && (
              <a
                href={`https://wa.me/91${lead.clientPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello ${lead.clientName}, regarding your policy for ${lead.vehicleNo || 'vehicle'}: ${submission.revertReason}. Please share the required document photo. Thank you.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 shrink-0 shadow-sm transition-all"
              >
                <MessageSquare size={14} />
                <span>Message Client on WhatsApp</span>
              </a>
            )}
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('form')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'form' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              1. Policy Form (25 Fields Text)
            </button>
            <button
              onClick={() => setActiveTab('documents')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'documents' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>2. Upload Documents & Merged PDF</span>
              <span className="px-1.5 py-0.2 bg-blue-100 text-blue-700 text-[10px] rounded-full font-bold">
                {requiredUploaded}/{requiredSlots.length}
              </span>
            </button>
            <button
              onClick={() => setActiveTab('preview')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'preview' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              3. WhatsApp / Text Preview
            </button>
          </div>

          {submission?.compiledPdfUrl && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 size={13} /> PDFs Ready
              </span>
              {submission.companyPdfUrl && (
                <a
                  href={submission.companyPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                >
                  <Download size={12} /> Company PDF
                </a>
              )}
              <a
                href={submission.compiledPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
              >
                <Download size={12} /> Full PDF (internal)
              </a>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 flex-1 overflow-y-auto space-y-6">
          {loading ? (
            <div className="py-20 text-center space-y-3">
              <RefreshCw size={32} className="animate-spin text-blue-600 mx-auto" />
              <p className="text-xs font-bold text-slate-500">Loading policy submission data...</p>
            </div>
          ) : activeTab === 'form' ? (
            /* TAB 1: 25-FIELD POLICY DETAILS FORM */
            <div className="space-y-6">
              
              {/* Section 1: Customer & Vehicle Info */}
              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-100 space-y-4">
                <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <Car size={15} className="text-blue-600" />
                  Vehicle & Customer Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Policy Type *</label>
                    <select
                      value={formData.policyType || DEFAULT_POLICY_TYPE}
                      onChange={e => {
                        const pt = e.target.value
                        const show = showsNcbAndInspection(pt)
                        const rateModeChanged = isManualRate(pt) !== isManualRate(formData.policyType)
                        if (rateModeChanged) lastQuoteKeyRef.current = ''
                        setFormData({
                          ...formData,
                          policyType: pt,
                          // A calculated rate must not stay as a hand-typed one, or the other way round
                          rate: rateModeChanged ? '' : formData.rate,
                          rateEdited: rateModeChanged ? false : formData.rateEdited,
                          ncbStatus: show ? formData.ncbStatus : '',
                          ncbReason: show ? formData.ncbReason : '',
                          inspectionStatus: show ? (formData.inspectionStatus || INSPECTION_NA) : INSPECTION_NA,
                        })
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {!(POLICY_TYPE_OPTIONS as readonly string[]).includes(formData.policyType || DEFAULT_POLICY_TYPE) && (
                        <option value={formData.policyType}>{formData.policyType} (old)</option>
                      )}
                      {POLICY_TYPE_OPTIONS.map((pt) => (
                        <option key={pt} value={pt}>{pt}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Vehicle Category *</label>
                    <select
                      value={formData.vehicleClass || ''}
                      onChange={e => updateVehicleSteps({ vehicleClass: e.target.value, vehicleSub: '', gvw: '' })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select category...</option>
                      {VEHICLE_CLASSES.map((vc) => (
                        <option key={vc} value={vc}>{vc}</option>
                      ))}
                    </select>
                    {formData.vehicleClass && (
                      <select
                        value={formData.vehicleSub || ''}
                        onChange={e => updateVehicleSteps({ vehicleSub: e.target.value, gvw: '' })}
                        className="mt-2 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select vehicle type...</option>
                        {(VEHICLE_SUBS[formData.vehicleClass] || []).map((vs) => (
                          <option key={vs} value={vs}>{vehicleSubLabel(vs)}</option>
                        ))}
                      </select>
                    )}
                    {formData.vehicleClass && (
                      <textarea
                        rows={2}
                        placeholder="Vehicle Description (make / model / notes)"
                        value={formData.vehicleDescription || ''}
                        onChange={e => setFormData({ ...formData, vehicleDescription: e.target.value })}
                        className="mt-2 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                    {isGoodsSub(formData.vehicleSub) && (
                      <div className="mt-2 space-y-1.5">
                        <input
                          type="number"
                          min={0}
                          required
                          placeholder="Enter GVW (kg) *"
                          value={formData.gvw || ''}
                          onChange={e => updateVehicleSteps({ gvw: e.target.value })}
                          className="w-full bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        {gvwInfo ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-black">
                            {gvwInfo.cls} <span className="font-bold text-blue-600">({gvwInfo.range})</span>
                          </span>
                        ) : formData.vehicleSub === GCV_HEAVY ? (
                          <span className="text-[10px] font-bold text-rose-600">GVW is required (LGV 0–7500, MGV 7501–12000, HGV above 12000)</span>
                        ) : !String(formData.gvw || '').trim() ? (
                          <span className="text-[10px] font-bold text-rose-600">GVW is required</span>
                        ) : null}
                      </div>
                    )}
                    {showRateType && (
                      <select
                        value={formData.rateType || ''}
                        onChange={e => setFormData({ ...formData, rateType: e.target.value })}
                        className="mt-2 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select rate...</option>
                        {RATE_TYPES.map((rt) => (
                          <option key={rt} value={rt}>{rt}</option>
                        ))}
                      </select>
                    )}
                    {needsGujaratPermit && (
                      <p className="mt-2 text-[10px] font-black text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 flex items-center gap-1">
                        <AlertCircle size={12} /> Gujarat Permit Compulsory
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Fuel Type *</label>
                    <select
                      value={formData.fuelType || ''}
                      onChange={e => setFormData({ ...formData, fuelType: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select fuel type...</option>
                      {FUEL_TYPES.map((ft) => (
                        <option key={ft} value={ft}>{ft}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Body Type</label>
                    <select
                      value={formData.bodyType || ''}
                      onChange={e => setFormData({ ...formData, bodyType: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select body type...</option>
                      {BODY_TYPES.map((bt) => (
                        <option key={bt} value={bt}>{bt}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Customer Type *</label>
                    <select
                      value={formData.customerType}
                      onChange={e => setFormData({ ...formData, customerType: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="New">New</option>
                      <option value="Existing">Existing</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Customer Category *</label>
                    <select
                      value={formData.customerCategory || ''}
                      onChange={e => setFormData({ ...formData, customerCategory: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {CUSTOMER_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Policy Count (KPI Metric) *</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, policyCount: 0.5 })}
                        className={`py-2 px-2.5 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                          Number(formData.policyCount) === 0.5
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        0.5 Count
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, policyCount: 1.0 })}
                        className={`py-2 px-2.5 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                          Number(formData.policyCount ?? 1.0) === 1.0
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        1.0 Count
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Reg No *</label>
                    <input
                      type="text"
                      placeholder="e.g. GJ36AJ3672"
                      value={formData.regNo}
                      onChange={e => setFormData({ ...formData, regNo: e.target.value.toUpperCase() })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-blue-500 uppercase"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Policy Expiry Date (DD/MM/YYYY) *</label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        placeholder="DD/MM/YYYY"
                        value={formData.expDate || ''}
                        onChange={e => setFormData({ ...formData, expDate: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 pr-10"
                      />
                      <input
                        type="date"
                        title="Pick Date"
                        className="absolute right-2 w-6 h-6 opacity-40 hover:opacity-100 cursor-pointer bg-transparent border-none text-transparent"
                        onChange={e => {
                          const val = e.target.value
                          if (val) {
                            const [y, m, d] = val.split('-')
                            setFormData({ ...formData, expDate: `${d}/${m}/${y}` })
                          }
                        }}
                      />
                    </div>
                  </div>

                  {showCf && renderDateField('CF Expiry Date', 'cfExpiryDate')}
                  {needsGujaratPermit && renderDateField('Gujarat Permit Expiry Date', 'gujaratPermitExpiry')}
                  {showNationalPermit && renderDateField('National Permit Expiry Date', 'nationalPermitExpiry')}
                  {renderDateField('PUC Expiry Date', 'pucExpiryDate')}

                  {showNcbInspection && (
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">NCB *</label>
                      <select
                        value={formData.ncbStatus || ''}
                        onChange={e => {
                          const val = e.target.value
                          setFormData({
                            ...formData,
                            ncbStatus: val,
                            ncb: val.toLowerCase(),
                            ncbReason: val === NCB_WITHOUT ? formData.ncbReason : '',
                          })
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select NCB...</option>
                        {NCB_STATUSES.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                      {formData.ncbStatus === NCB_WITH && (
                        <p className={`mt-1.5 text-[10px] font-bold ${getCategoryDocs('NCB_CONFIRMATION_SS').length > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {getCategoryDocs('NCB_CONFIRMATION_SS').length > 0 ? 'NCB confirmation screenshot uploaded' : 'NCB confirmation screenshot required'}
                        </p>
                      )}
                      {formData.ncbStatus === NCB_WITHOUT && (
                        <select
                          value={formData.ncbReason || ''}
                          onChange={e => setFormData({ ...formData, ncbReason: e.target.value })}
                          className="mt-2 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">Select reason *</option>
                          {NCB_REASONS.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  <div className="sm:col-span-2 md:col-span-3 space-y-3">
                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Mobile No. 1 *</label>
                        <input
                          type="text"
                          placeholder="e.g. 98792 77112"
                          value={formData.mobileNo1}
                          onChange={e => setFormData({ ...formData, mobileNo1: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Mobile No. 2</label>
                        <input
                          type="text"
                          placeholder="e.g. 97222 06434"
                          value={formData.mobileNo2}
                          onChange={e => setFormData({ ...formData, mobileNo2: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3.5">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Name</label>
                        <input
                          type="text"
                          placeholder="First name"
                          value={formData.customerFirstName || ''}
                          onChange={e => setFormData({ ...formData, customerFirstName: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Surname</label>
                        <input
                          type="text"
                          placeholder="Surname"
                          value={formData.customerSurname || ''}
                          onChange={e => setFormData({ ...formData, customerSurname: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">City</label>
                        <input
                          type="text"
                          placeholder="City"
                          value={formData.customerCity || ''}
                          onChange={e => setFormData({ ...formData, customerCity: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>

                </div>
              </div>

              {/* Section 2: Financials & Rates */}
              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-100 space-y-4">
                <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <Shield size={15} className="text-emerald-600" />
                  Premium & Financials
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Segment *</label>
                      <select
                        value={formData.rateCategoryId || ''}
                        onChange={e => {
                          const cat = rateCategories.find(c => c.id === e.target.value)
                          setFormData((prev: Record<string, unknown>) => ({
                            ...prev,
                            rateCategoryId: cat?.id || '',
                            rateCategoryName: cat?.name || '',
                            rateCompanyId: '',
                            rateCompanyName: '',
                            rate: isManualRate(prev.policyType) ? prev.rate : '',
                            rateEdited: false,
                          }))
                        }}
                        className={inputCls}
                      >
                        <option value="">Select segment...</option>
                        {rateCategories.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Insurance Company *</label>
                      <select
                        value={formData.rateCompanyId || ''}
                        disabled={!formData.rateCategoryId}
                        onChange={e => {
                          const comp = rateCompanies.find(c => c.id === e.target.value)
                          setFormData((prev: Record<string, unknown>) => ({
                            ...prev,
                            rateCompanyId: comp?.id || '',
                            rateCompanyName: comp?.name || '',
                            insCompany: comp?.name || prev.insCompany || '',
                            rate: isManualRate(prev.policyType) ? prev.rate : '',
                            rateEdited: false,
                          }))
                        }}
                        className={`${inputCls} disabled:bg-slate-100 disabled:text-slate-400`}
                      >
                        <option value="">{formData.rateCategoryId ? 'Select company...' : 'Select segment first'}</option>
                        {formData.rateCompanyId && !companiesForSegment.some(c => c.id === formData.rateCompanyId) && (
                          <option value={formData.rateCompanyId}>{formData.rateCompanyName || 'Selected company'}</option>
                        )}
                        {companiesForSegment.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Net Premium (₹) *</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g. 5000"
                          value={formData.netPremium || ''}
                          onChange={e => setFormData({ ...formData, netPremium: e.target.value, rate: formData.rateCompanyId && !isManualRate(formData.policyType) ? '' : formData.rate, rateEdited: false })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Total Premium (with GST) (₹) *</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g. 5900"
                          value={formData.totalPremium || ''}
                          onChange={e => setFormData({ ...formData, totalPremium: e.target.value, rate: formData.rateCompanyId && !isManualRate(formData.policyType) ? '' : formData.rate, rateEdited: false })}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">{isManualRate(formData.policyType) ? 'Third Party Rate (₹) - enter manually' : formData.rateEdited ? 'Approved Rate (₹) - edited by hand' : 'Approved Rate (₹) - auto, you can edit'}</label>
                      {isManualRate(formData.policyType) ? (
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g. 5900"
                          value={formData.rate || ''}
                          onChange={e => setFormData({ ...formData, rate: e.target.value })}
                          className={inputCls}
                        />
                      ) : (
                        <input
                          type="number"
                          min={0}
                          placeholder={quoteLoading ? 'Calculating...' : 'Auto from company & premiums, or type'}
                          value={formData.rate || ''}
                          onChange={e => setFormData({ ...formData, rate: e.target.value, rateEdited: true })}
                          className={inputCls}
                        />
                      )}
                      {!isManualRate(formData.policyType) && formData.rateEdited && quotedRate && quotedRate !== String(formData.rate) && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, rate: quotedRate, rateEdited: false })}
                          className="mt-1 text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                        >
                          Use calculated rate ₹{quotedRate}
                        </button>
                      )}
                      {quoteNotFound && (
                        <p className="mt-1 text-[10px] font-bold text-rose-600">No rate set for this company/segment. You can type it.</p>
                      )}
                      {!quoteNotFound && quoteRemarks && (
                        <p className="mt-1 text-[10px] font-bold text-slate-500">{quoteRemarks}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Rs from Customer (₹) *</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="e.g. 7000"
                        value={formData.rsFromCustomer}
                        onChange={e => setFormData({ ...formData, rsFromCustomer: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Rate Confirmation SS</label>
                    <select
                      value={formData.rateConfirmationSS}
                      onChange={e => setFormData({ ...formData, rateConfirmationSS: e.target.value })}
                      className={inputCls}
                    >
                      <option value="YES">YES</option>
                      <option value="NO">NO</option>
                      <option value="N.A.">N.A.</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Payment Mode</label>
                    <select
                      value={formData.paymentMode}
                      onChange={e => setFormData({ ...formData, paymentMode: e.target.value })}
                      className={inputCls}
                    >
                      {PAYMENT_MODE_OPTIONS.map(pm => (
                        <option key={pm.value} value={pm.value}>{pm.label}</option>
                      ))}
                    </select>
                    {isChequeMode && (
                      <div className="mt-2 space-y-2 bg-blue-50 p-2.5 rounded-xl border border-blue-200">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            placeholder="Deposit Amount (₹)"
                            value={formData.chequeDepositAmount || ''}
                            onChange={e => setFormData({ ...formData, chequeDepositAmount: e.target.value })}
                            className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                          />
                          <input
                            type="date"
                            value={formData.chequeDepositDate || ''}
                            onChange={e => setFormData({ ...formData, chequeDepositDate: e.target.value })}
                            className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                          />
                        </div>
                        <p className="text-[10px] font-bold text-slate-600">
                          {getCategoryDocs('CHEQUE_PHOTO').length > 0
                            ? 'Cheque Photo uploaded'
                            : 'Upload the cheque photo in the Documents tab (if applicable)'}
                        </p>
                      </div>
                    )}
                    {formData.paymentMode === 'other' && (
                      <div className="mt-2">
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Description</label>
                        <textarea
                          rows={3}
                          placeholder="Cashback jama hoy / bijo koi hisab hoy etc..."
                          value={formData.otherPaymentDescription || ''}
                          onChange={e => setFormData({ ...formData, otherPaymentDescription: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Note / Received / Baki / Due Date (credit-type modes + Cheque to Torque) */}
                {showAmountBox && (
                  <div className="bg-purple-50/80 border border-purple-200 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-black text-purple-900 uppercase tracking-wide">
                        <Calendar size={15} className="text-purple-600" />
                        Received & Baki
                      </div>
                      {isCreditMode && (
                        <span className="text-[10px] font-black text-rose-700 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5 flex items-center gap-1">
                          <AlertCircle size={11} /> Needs manager approval before the policy is issued
                        </span>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Note</label>
                      <input
                        type="text"
                        placeholder="Add money from policy to money from customer"
                        value={formData.paymentNote || ''}
                        onChange={e => setFormData({ ...formData, paymentNote: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Received (₹)</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g. 30000"
                          value={formData.receivedAmount || ''}
                          onChange={e => setFormData({ ...formData, receivedAmount: e.target.value })}
                          className={`${inputCls} ${receivedError ? 'border-rose-400 ring-1 ring-rose-300' : ''}`}
                        />
                        {receivedError && (
                          <p className="mt-1 text-[10px] font-bold text-rose-600">Received can&apos;t be more than Rs from Customer</p>
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">Baki (₹)</label>
                        <input
                          type="text"
                          readOnly
                          value={bakiNow}
                          className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-black text-slate-800 cursor-not-allowed"
                        />
                      </div>
                      {renderDateField(bakiNow > 0 ? 'Due Date *' : 'Due Date', 'creditDueDate')}
                    </div>
                    {formData.paymentMode === 'staff_salary' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="text-[11px] font-bold text-slate-600 block mb-1">Employee</label>
                          <input
                            type="text"
                            readOnly
                            value={formData.staffSalaryUserName || (fullLead?.assignee?.fullName ?? '') || 'No salesperson assigned'}
                            className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 cursor-not-allowed"
                          />
                        </div>
                        <p className="text-[11px] font-bold text-purple-800 self-end">
                          Upaad ₹{bakiNow} is added for this employee after manager approval and deducted from salary in the due-date month.
                        </p>
                      </div>
                    )}
                    {isCreditMode && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {/* Upload Amount & Due Date Confirmation Screenshot */}
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            Amount & Due Date Confirmation Screenshot
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="file"
                              id="amount_due_ss_file_input"
                              accept="application/pdf,image/*"
                              className="hidden"
                              onChange={e => {
                                const file = e.target.files?.[0]
                                if (file) {
                                  handleUploadFile('AMOUNT_DUE_DATE_SS', file)
                                  setFormData({ ...formData, amountDueDateMsgSS: 'Yes (Uploaded)' })
                                  e.target.value = ''
                                }
                              }}
                            />
                            <label
                              htmlFor="amount_due_ss_file_input"
                              className="cursor-pointer inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-purple-300 text-purple-900 px-3 py-2 rounded-xl text-xs font-bold shadow-2xs transition-colors flex-1 justify-center"
                            >
                              <Upload size={13} />
                              {uploadingCategory === 'AMOUNT_DUE_DATE_SS' ? 'Uploading...' : 'Upload Confirmation Screenshot (PDF / Image)'}
                            </label>
                          </div>

                          {getCategoryDocs('AMOUNT_DUE_DATE_SS').map((doc: any) => (
                            <div key={doc.id || doc.filePath} className="flex items-center justify-between bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 mt-2 text-xs">
                              <a href={doc.filePath} target="_blank" rel="noreferrer" className="text-purple-700 font-bold hover:underline truncate max-w-[220px] flex items-center gap-1">
                                <ExternalLink size={12} /> {doc.fileName || 'Confirmation_SS.jpg'}
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDeleteDoc(doc.id, 'AMOUNT_DUE_DATE_SS')}
                                className="text-red-500 hover:text-red-700 font-bold text-xs ml-2 cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Customer Confirmation WhatsApp Message (single combined message) */}
                <div className="bg-white border border-purple-200 rounded-xl p-4 space-y-3 mt-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center text-purple-700">
                        <MessageSquare size={16} />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-purple-950">Customer Confirmation Message</h4>
                        <p className="text-[11px] text-purple-600 font-medium">All details in one WhatsApp message</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyMessage}
                        className="px-2.5 py-1.5 bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                      >
                        {msgCopied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        {msgCopied ? 'Copied!' : 'Copy'}
                      </button>
                      <a
                        href={`https://wa.me/${(formData.mobileNo1 || lead?.clientPhone || '').replace(/\D/g, '')}?text=${encodeURIComponent(buildCombinedMessage())}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                      >
                        <MessageSquare size={13} />
                        Share on WhatsApp
                      </a>
                    </div>
                  </div>
                  <pre className="w-full bg-slate-50/70 border border-purple-100 rounded-lg p-3 text-xs text-slate-800 font-medium leading-relaxed font-sans whitespace-pre-wrap">
                    {buildCombinedMessage()}
                  </pre>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Other Works</label>
                    <input
                      type="text"
                      placeholder="e.g. fitness / rto transfer if any"
                      value={formData.otherWorks}
                      onChange={e => setFormData({ ...formData, otherWorks: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: HP, Inspection & Description */}
              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-100 space-y-4">
                <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <FileText size={15} className="text-blue-600" />
                  HP, Inspection & Description
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">HP (Hypothecation)</label>
                    <select
                      value={hpSelection}
                      onChange={e => {
                        const v = e.target.value
                        setHpSelection(v)
                        if (v === 'As per RC') {
                          setFormData({ ...formData, hpDetails: 'As per RC' })
                        } else if (v === 'NO HP') {
                          setFormData({ ...formData, hpDetails: 'NO HP' })
                        } else {
                          // Other selected - if it was previously As per RC or NO HP, clear for typing
                          if (!formData.hpDetails || formData.hpDetails.toLowerCase() === 'as per rc' || formData.hpDetails.toUpperCase() === 'NO HP') {
                            setFormData({ ...formData, hpDetails: '' })
                          }
                        }
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="As per RC">As per RC</option>
                      <option value="NO HP">NO HP</option>
                      <option value="Other">Other - Manual type</option>
                    </select>

                    {hpSelection === 'Other' && (
                      <div className="mt-2">
                        <input
                          type="text"
                          placeholder="Type HP / Bank details manually..."
                          value={formData.hpDetails && formData.hpDetails.toLowerCase() !== 'as per rc' && formData.hpDetails.toUpperCase() !== 'NO HP' ? formData.hpDetails : ''}
                          onChange={e => setFormData({ ...formData, hpDetails: e.target.value })}
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                          autoFocus
                        />
                      </div>
                    )}
                  </div>

                  {showNcbInspection && (
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Inspection *</label>
                      <select
                        value={formData.inspectionStatus || INSPECTION_NA}
                        onChange={e => setFormData({ ...formData, inspectionStatus: e.target.value })}
                        className={inputCls}
                      >
                        {!(INSPECTION_OPTIONS as readonly string[]).includes(formData.inspectionStatus || INSPECTION_NA) && (
                          <option value={formData.inspectionStatus}>{formData.inspectionStatus} (old)</option>
                        )}
                        {INSPECTION_OPTIONS.map((io) => (
                          <option key={io} value={io}>{io}</option>
                        ))}
                      </select>
                      {inspectionActive && (
                        <p className={`mt-1.5 text-[10px] font-bold flex items-center gap-1 ${getCategoryDocs('INSPECTION_REPORT').length > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                          <FileText size={11} />
                          {getCategoryDocs('INSPECTION_REPORT').length > 0
                            ? `Inspection Report uploaded (${getCategoryDocs('INSPECTION_REPORT').length})`
                            : 'Upload Inspection Report in the Documents tab'}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Description</label>
                    <textarea
                      rows={3}
                      placeholder="e.g. 0 dep + rsa + key replacement"
                      value={formData.description || ''}
                      onChange={e => setFormData({ ...formData, description: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {/* Single end-of-form action */}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={saving}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-black shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>{saving ? 'Saving...' : 'Continue'}</span>
                  <ArrowRight size={16} />
                </button>
              </div>

            </div>
          ) : activeTab === 'documents' ? (
            /* TAB 2: DOCUMENT UPLOADER + TWO PDFs */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-slate-900">Upload Documents</h4>
                  <p className="text-xs text-slate-500 font-medium">
                    Only documents marked Required must be uploaded. Click &quot;Create PDFs&quot; when done to get the Company PDF and the Full PDF.
                  </p>
                </div>
                <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-xl text-xs font-black border border-blue-200">
                  Required: {requiredUploaded} / {requiredSlots.length} uploaded
                </span>
              </div>

              {submission?.compiledPdfUrl && (
                <div className="flex flex-wrap items-center gap-2 bg-emerald-50/60 border border-emerald-200 rounded-2xl p-3">
                  <span className="text-xs font-black text-emerald-800 flex items-center gap-1 mr-auto">
                    <CheckCircle2 size={14} /> PDFs ready
                  </span>
                  {submission.companyPdfUrl ? (
                    <a
                      href={submission.companyPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <Download size={13} /> Company PDF
                    </a>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-500">No Company PDF (no company documents uploaded)</span>
                  )}
                  <a
                    href={submission.compiledPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download size={13} /> Full PDF (internal)
                  </a>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {docSlots.map((slot) => renderDocCard(slot.key, slot.label, slot.required, slot.key === 'INSPECTION_REPORT' && inspectionActive, true))}
              </div>

              {olderCategories.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-black text-slate-600 uppercase tracking-wider">Older uploads</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {olderCategories.map((cat) => renderDocCard(cat, docCategoryLabel(cat), false, false, false))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* TAB 3: WHATSAPP FORMATTED PREVIEW */
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-slate-900">WhatsApp / ERP Form Summary</h4>
                  <p className="text-xs text-slate-500 font-medium">
                    This formatted text can be copied with 1-click and pasted directly into WhatsApp or external policy booking systems.
                  </p>
                </div>
                <button
                  onClick={handleCopyText}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-sm ${
                    copied ? 'bg-emerald-500 text-white' : 'bg-slate-900 hover:bg-black text-white'
                  }`}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Copied to Clipboard!' : 'Copy Summary Text'}</span>
                </button>
              </div>

              <div className="bg-slate-900 text-emerald-400 p-5 rounded-2xl font-mono text-xs whitespace-pre-wrap leading-relaxed shadow-inner overflow-x-auto border border-slate-800">
                {generateFormattedText()}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Toolbar */}
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <span>Status: <strong className="text-slate-900">{status}</strong></span>
            {uploadedCount > 0 && <span>• {uploadedCount} Docs Attached</span>}
            {submission?.compiledPdfUrl && <span className="text-emerald-600">• PDFs Ready</span>}
          </div>

          {activeTab !== 'form' && (
          <div className="flex flex-wrap items-center gap-2">
            {/* 1. Save Form Draft */}
            <button
              onClick={() => handleSaveDraft()}
              disabled={saving}
              className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving Form...' : 'Save Form Draft'}
            </button>

            {/* 2. Merge Uploaded Documents into PDF */}
            <button
              onClick={handleCompilePdf}
              disabled={compiling || uploadedCount === 0}
              title={uploadedCount === 0 ? 'Upload documents first' : 'Create the Company PDF and the Full PDF (internal)'}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Sparkles size={14} className={compiling ? 'animate-spin' : ''} />
              <span>{compiling ? 'Creating PDFs...' : 'Create PDFs'}</span>
            </button>

            {/* 3. Send to Manager */}
            <button
              onClick={handleSubmitToManager}
              disabled={submitting || !submission?.compiledPdfUrl || status === 'Pending_Review'}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer ${
                status === 'Pending_Review'
                  ? 'bg-amber-500 text-white cursor-default'
                  : 'bg-slate-900 hover:bg-black text-white disabled:opacity-40 disabled:cursor-not-allowed'
              }`}
            >
              <Send size={14} />
              <span>{status === 'Pending_Review' ? 'Submitted to Manager' : 'Send to Manager'}</span>
            </button>
          </div>
          )}
        </div>

      </div>
    </div>
  )
}
