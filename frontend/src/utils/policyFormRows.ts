import { formatToDateMonthYear, PAYMENT_MODE_OPTIONS } from '../components/LeadPolicySubmissionModal';
import { computeBaki, isChequeMode, NCB_WITHOUT, reviewRateLabel, showsReceivedBaki } from '../components/policyFormOptions';

type Row = { label: string; value: string };

/** Everything the staff filled in "Policy To Be Done", grouped like the form. Empty answers show as N/A. */
export function policyFormSections(item: any): { title: string; rows: Row[] }[] {
  const fd = item?.submission?.formData || {};
  const text = (v: any) => String(v ?? '').trim() || 'N/A';
  const date = (v: any) => text(formatToDateMonthYear(v));
  const rs = (v: any) => (String(v ?? '').trim() ? `₹${v}` : 'N/A');
  const row = (label: string, value: string): Row => ({ label, value });
  /** Only shown when it was filled in. */
  const opt = (label: string, value: string): Row[] => (value === 'N/A' ? [] : [row(label, value)]);
  const mode = fd.paymentMode;
  const modeLabel = (PAYMENT_MODE_OPTIONS.find((o) => o.value === mode)?.label || mode || '').replace(/^\d+\.\s*/, '');
  const fullName = [fd.customerFirstName, fd.customerSurname].filter(Boolean).join(' ');

  return [
    {
      title: 'Vehicle & Policy',
      rows: [
        row('Registration No', text(fd.regNo || item?.vehicleNo)),
        row('Vehicle Category', text(fd.vehicleType)),
        ...opt('Vehicle Description', text(fd.vehicleDescription)),
        ...opt('Rate Type', text(fd.rateType)),
        ...opt('GVW (kg)', text(fd.gvw)),
        row('Body Type', text(fd.bodyType)),
        row('Fuel Type', text(fd.fuelType)),
        row('Policy Type', text(fd.policyType)),
        row('NCB', text(fd.ncbStatus || fd.ncb)),
        ...(fd.ncbStatus === NCB_WITHOUT ? [row('Without NCB Reason', text(fd.ncbReason))] : []),
        row('Customer Type', text(fd.customerType)),
        row('Customer Category', text(fd.customerCategory)),
        row('Policy Expiry Date', date(fd.expDate || item?.expiryDate)),
        ...opt('CF Expiry Date', date(fd.cfExpiryDate)),
        ...opt('Gujarat Permit Expiry', date(fd.gujaratPermitExpiry || fd.gujaratPermitExpiryDate)),
        ...opt('National Permit Expiry', date(fd.nationalPermitExpiry || fd.nationalPermitExpiryDate)),
        row('PUC Expiry Date', date(fd.pucExpiryDate)),
      ],
    },
    {
      title: 'Contact & Payment',
      rows: [
        row('Customer Name', text(fullName || item?.clientName)),
        row('City', text(fd.customerCity)),
        row('Mobile No 1', text(fd.mobileNo1 || item?.clientPhone)),
        row('Mobile No 2', text(fd.mobileNo2)),
        ...opt('Segment', text(fd.rateCategoryName)),
        row('Insurance Company', text(fd.rateCompanyName || fd.insCompany)),
        row('Net Premium', rs(fd.netPremium)),
        row('Total Premium (with GST)', rs(fd.totalPremium)),
        row(reviewRateLabel(fd), rs(fd.rate)),
        row('Rs from Customer', rs(fd.rsFromCustomer)),
        row('Payment Mode', text(modeLabel)),
        ...(isChequeMode(mode)
          ? [row('Cheque Deposit Amount', rs(fd.chequeDepositAmount)), row('Cheque Deposit Date', date(fd.chequeDepositDate))]
          : []),
        ...(showsReceivedBaki(mode)
          ? [
              row('Received', rs(fd.receivedAmount)),
              row('Baki', rs(fd.receivedAmount || !fd.creditAmount ? computeBaki(fd.rsFromCustomer, fd.receivedAmount) : fd.creditAmount)),
              row('Due Date', date(fd.creditDueDate || fd.dueDate)),
            ]
          : []),
        ...(mode === 'staff_salary' ? [row('Upaad For', text(fd.staffSalaryUserName))] : []),
        ...(mode === 'other' ? [row('Payment Description', text(fd.otherPaymentDescription))] : []),
        ...opt('Payment Note', text(fd.paymentNote)),
      ],
    },
    {
      title: 'HP, Inspection & Description',
      rows: [
        row('HP (Hypothecation)', text(fd.hpDetails)),
        row('Inspection', text(fd.inspectionStatus)),
        row('Description', text(fd.description)),
        ...opt('New Name', text(fd.newName)),
        ...opt('Other Works', text(fd.otherWorks)),
      ],
    },
  ];
}
