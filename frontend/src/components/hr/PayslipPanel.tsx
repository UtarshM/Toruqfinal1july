import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { api } from '../../utils/api';
import { Btn, C, fmtDate, money, StateView, ui } from './ui';

interface PayslipItem { month: string; netAmount: number }
interface Line { label: string; amount: number }
interface Payslip {
  month: string;
  employee?: { name?: string; role?: string; joiningDate?: string | null };
  company?: any;
  attendance?: {
    daysInMonth?: number;
    payableDays?: number;
    fullDays?: number;
    halfDays?: number;
    absentDays?: number;
    leaves?: number;
    unpaidLeaves?: number;
    weekOffs?: number;
    holidays?: number;
    overtime?: number;
  };
  earnings?: Line[];
  deductions?: Line[];
  grossEarnings?: number;
  totalDeductions?: number;
  netPay?: number;
  finalizedAt?: string | null;
}
interface Arrears {
  held: number;
  paid: number;
  outstanding: number;
  entries: { id: string; month: string; kind: 'held' | 'paid'; amount: number; note?: string }[];
}

const NOT_READY = 'Payslip is available once payroll for this month is finalised.';

export const monthLabel = (m?: string) => {
  const r = String(m || '').match(/^(\d{4})-(\d{2})/);
  if (!r) return m || '—';
  return new Date(Number(r[1]), Number(r[2]) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};

const companyName = (c: any) => (typeof c === 'string' ? c : c?.name || c?.companyName || 'Company');
const companyAddress = (c: any) => (c && typeof c === 'object' ? c.address || '' : '');

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);

function buildHtml(p: Payslip) {
  const a = p.attendance || {};
  const rows = (lines: Line[] = []) =>
    lines.length
      ? lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${esc(money(l.amount))}</td></tr>`).join('')
      : '<tr><td colspan="2" class="m">—</td></tr>';
  const att: [string, unknown][] = [
    ['Days in month', a.daysInMonth],
    ['Payable days', a.payableDays],
    ['Full days', a.fullDays],
    ['Half days', a.halfDays],
    ['Absent', a.absentDays],
    ['Leaves', a.leaves],
    ['Unpaid leaves', a.unpaidLeaves],
    ['Week offs', a.weekOffs],
    ['Holidays', a.holidays],
    ['Overtime', a.overtime],
  ];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#0F172A;padding:28px;font-size:12px}
h1{margin:0;font-size:20px}.m{color:#64748B}.r{text-align:right}
.hdr{display:flex;justify-content:space-between;border-bottom:2px solid #002FA7;padding-bottom:10px;margin-bottom:14px}
table{width:100%;border-collapse:collapse;margin-top:6px}td,th{padding:6px 8px;border-bottom:1px solid #E2E8F0;text-align:left}
th{background:#F8FAFC;font-size:11px;text-transform:uppercase;color:#64748B}
.grid{display:flex;gap:16px}.grid>div{flex:1}
.att{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.att span{background:#F1F5F9;border-radius:6px;padding:4px 8px}
.net{margin-top:16px;background:#002FA7;color:#fff;border-radius:10px;padding:14px;display:flex;justify-content:space-between;font-size:16px;font-weight:700}
</style></head><body>
<div class="hdr"><div><h1>${esc(companyName(p.company))}</h1><div class="m">${esc(companyAddress(p.company))}</div></div>
<div class="r"><b>Payslip</b><div class="m">${esc(monthLabel(p.month))}</div></div></div>
<div><b>${esc(p.employee?.name || '')}</b> <span class="m">· ${esc(p.employee?.role || '')}</span></div>
<div class="m">Joined: ${esc(fmtDate(p.employee?.joiningDate))}</div>
<div class="att">${att.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v ?? 0)}</b></span>`).join('')}</div>
<div class="grid">
<div><table><tr><th>Earnings</th><th class="r">Amount</th></tr>${rows(p.earnings)}
<tr><td><b>Gross earnings</b></td><td class="r"><b>${esc(money(p.grossEarnings))}</b></td></tr></table></div>
<div><table><tr><th>Deductions</th><th class="r">Amount</th></tr>${rows(p.deductions)}
<tr><td><b>Total deductions</b></td><td class="r"><b>${esc(money(p.totalDeductions))}</b></td></tr></table></div>
</div>
<div class="net"><span>Net Pay</span><span>${esc(money(p.netPay))}</span></div>
<p class="m">${p.finalizedAt ? `Finalised on ${esc(fmtDate(p.finalizedAt))}. ` : ''}This is a system-generated payslip.</p>
</body></html>`;
}

function Table({ title, lines, total, totalLabel, color }: { title: string; lines?: Line[]; total?: number; totalLabel: string; color: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.label}>{title.toUpperCase()}</Text>
      {(lines || []).length === 0 ? <Text style={ui.muted}>—</Text> : null}
      {(lines || []).map((l, i) => (
        <View key={`${l.label}-${i}`} style={[ui.between, { paddingVertical: 3 }]}>
          <Text style={{ fontSize: 13, color: C.text, flex: 1 }}>{l.label}</Text>
          <Text style={{ fontSize: 13, color: C.text, fontWeight: '600' }}>{money(l.amount)}</Text>
        </View>
      ))}
      <View style={[ui.between, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }]}>
        <Text style={ui.title}>{totalLabel}</Text>
        <Text style={[ui.title, { color }]}>{money(total)}</Text>
      </View>
    </View>
  );
}

export default function PayslipPanel() {
  const [items, setItems] = useState<PayslipItem[]>([]);
  const [arrears, setArrears] = useState<Arrears | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [month, setMonth] = useState<string | null>(null);
  const [slip, setSlip] = useState<Payslip | null>(null);
  const [slipLoading, setSlipLoading] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, arr] = await Promise.all([
        api.get('/hr/payslip'),
        api.get('/hr/arrears').catch(() => null),
      ]);
      setItems(list?.items || []);
      setArrears(arr || null);
    } catch (e: any) {
      setError(e?.message || 'Could not load payslips');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openMonth = async (m: string) => {
    setMonth(m);
    setSlip(null);
    setSlipError(null);
    setSlipLoading(true);
    try {
      const res = await api.get(`/hr/payslip?month=${encodeURIComponent(m)}`);
      setSlip(res);
    } catch (e: any) {
      setSlipError(e?.message || 'Could not load payslip');
    } finally {
      setSlipLoading(false);
    }
  };

  const download = async () => {
    if (!slip) return;
    setPrinting(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: buildHtml(slip) });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Payslip', UTI: 'com.adobe.pdf' });
      } else {
        Alert.alert('Payslip', `PDF saved to ${uri}`);
      }
    } catch (e: any) {
      Alert.alert('Payslip', e?.message || 'Could not create the PDF');
    } finally {
      setPrinting(false);
    }
  };

  const outstanding = Number(arrears?.outstanding || 0);
  const a = slip?.attendance || {};
  const chips: [string, unknown, string][] = [
    ['Payable', a.payableDays, C.primary],
    ['Present', a.fullDays, C.green],
    ['Half', a.halfDays, C.amber],
    ['Absent', a.absentDays, C.red],
    ['Leave', a.leaves, C.muted],
    ['Unpaid', a.unpaidLeaves, C.red],
    ['Week off', a.weekOffs, C.muted],
    ['Holiday', a.holidays, C.muted],
    ['OT', a.overtime, C.primary],
  ];

  return (
    <View style={{ gap: 12 }}>
      {outstanding > 0 && arrears ? (
        <View style={[ui.card, { borderColor: C.amber + '55', backgroundColor: '#FFFBEB' }]}>
          <View style={ui.row}>
            <Ionicons name="hourglass-outline" size={18} color={C.amber} />
            <Text style={[ui.h, { flex: 1 }]}>Salary held (arrears)</Text>
            <Text style={[ui.h, { color: C.amber }]}>{money(outstanding)}</Text>
          </View>
          <Text style={ui.helper}>
            Held {money(arrears.held)} · Released {money(arrears.paid)}
          </Text>
          {(arrears.entries || []).slice(0, 5).map((e) => (
            <View key={e.id} style={ui.between}>
              <Text style={[ui.muted, { flex: 1 }]} numberOfLines={1}>
                {monthLabel(e.month)} · {e.kind === 'held' ? 'Held' : 'Released'}
                {e.note ? ` · ${e.note}` : ''}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: e.kind === 'held' ? C.amber : C.green }}>
                {e.kind === 'held' ? '' : '+'}
                {money(e.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={ui.card}>
        <View style={ui.between}>
          <Text style={ui.h}>My payslips</Text>
          <Pressable onPress={load} hitSlop={10} accessibilityRole="button" accessibilityLabel="Refresh payslips">
            <Ionicons name="refresh" size={18} color={C.muted} />
          </Pressable>
        </View>
        <StateView
          loading={loading}
          error={error}
          empty={!loading && !error && items.length === 0 ? 'No finalised payslips yet.' : null}
          onRetry={load}
        />
        {!loading && !error
          ? items.map((it) => {
              const on = it.month === month;
              return (
                <Pressable
                  key={it.month}
                  onPress={() => openMonth(it.month)}
                  accessibilityRole="button"
                  accessibilityLabel={`Payslip ${monthLabel(it.month)}`}
                  style={[
                    ui.between,
                    { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: on ? C.primary : C.border },
                    on && { backgroundColor: C.primary + '0D' },
                  ]}
                >
                  <View style={ui.row}>
                    <Ionicons name="document-text-outline" size={18} color={on ? C.primary : C.muted} />
                    <Text style={ui.title}>
                      {monthLabel(it.month)} · {money(it.netAmount)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={C.faint} />
                </Pressable>
              );
            })
          : null}
      </View>

      {month ? (
        <View style={ui.card}>
          {slipLoading ? <StateView loading /> : null}
          {!slipLoading && slipError ? (
            slipError === NOT_READY || /finalis|finaliz/i.test(slipError) ? (
              <View style={ui.state}>
                <Ionicons name="time-outline" size={26} color={C.faint} />
                <Text style={ui.title}>{monthLabel(month)}</Text>
                <Text style={[ui.muted, { textAlign: 'center' }]}>{NOT_READY}</Text>
              </View>
            ) : (
              <StateView error={slipError} onRetry={() => openMonth(month)} />
            )
          ) : null}
          {!slipLoading && slip ? (
            <View style={{ gap: 12 }}>
              <View style={[ui.between, { borderBottomWidth: 2, borderBottomColor: C.primary, paddingBottom: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[ui.h, { fontSize: 16 }]}>{companyName(slip.company)}</Text>
                  {companyAddress(slip.company) ? <Text style={ui.muted}>{companyAddress(slip.company)}</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={ui.label}>PAYSLIP</Text>
                  <Text style={ui.title}>{monthLabel(slip.month)}</Text>
                </View>
              </View>

              <View style={{ gap: 2 }}>
                <Text style={ui.title}>{slip.employee?.name || '—'}</Text>
                <Text style={ui.muted}>
                  {slip.employee?.role || '—'} · Joined {fmtDate(slip.employee?.joiningDate)}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {chips.map(([label, v, color]) => (
                  <View key={label} style={[ui.chip, { backgroundColor: color + '14' }]}>
                    <Text style={[ui.chipText, { color }]}>
                      {label} {Number(v ?? 0)}
                    </Text>
                  </View>
                ))}
              </View>
              {a.daysInMonth ? <Text style={ui.helper}>{a.daysInMonth} days in month</Text> : null}

              <Table title="Earnings" lines={slip.earnings} total={slip.grossEarnings} totalLabel="Gross earnings" color={C.green} />
              <Table title="Deductions" lines={slip.deductions} total={slip.totalDeductions} totalLabel="Total deductions" color={C.red} />

              <View style={{ backgroundColor: C.primary, borderRadius: 16, padding: 16, gap: 2 }}>
                <Text style={{ color: '#FFFFFFB3', fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>NET PAY</Text>
                <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '900' }}>{money(slip.netPay)}</Text>
                {slip.finalizedAt ? (
                  <Text style={{ color: '#FFFFFFB3', fontSize: 11 }}>Finalised {fmtDate(slip.finalizedAt)}</Text>
                ) : null}
              </View>

              <Btn label="Download PDF" icon="download-outline" onPress={download} loading={printing} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
