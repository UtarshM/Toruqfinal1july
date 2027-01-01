import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Alert,
  Modal,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import Sidebar from '../../src/components/Sidebar';
import AppFooter from '../../src/components/AppFooter';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import type { HisabSummary, HisabStaffRow } from '../../src/components/home/HisabSummaryCard';
import DatePickerSelector from '../../src/components/DatePickerSelector';
import HisabApprovals, { type HisabRequest } from '../../src/components/hisab/HisabApprovals';
import HisabChangeLog, { HisabEntryHistorySheet } from '../../src/components/hisab/HisabChangeLog';

type Mode = 'Cash' | 'Online' | 'Other';
type EntryType = 'INCOME' | 'EXPENSE';

interface HisabItem {
  id: string;
  entryDate: string;
  entryType: EntryType;
  amount: number;
  category?: string;
  description: string;
  note: string;
  gadiNumber: string;
  staffName: string;
  staffUserId: string | null;
  paymentMode: Mode;
  createdByName: string;
  createdAt: string;
}

interface FormState {
  id: string | null;
  entryDate: string;
  entryType: EntryType;
  amount: string;
  category: string;
  description: string;
  staffName: string;
  staffUserId: string | null;
  paymentMode: Mode;
}

interface Category {
  name: string;
  type: 'INCOME' | 'EXPENSE' | 'BOTH';
}

interface Staff {
  id: string;
  fullName: string;
}

const PAGE_SIZE = 30;
const C = { ink: '#0F172A', muted: '#64748B', primary: '#002FA7', green: '#059669', red: '#E11D48', border: '#E2E8F0' };

const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const isValidDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const shiftDate = (s: string, days: number) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** YYYY-MM-DD -> DD/MM/YYYY. Hisab always shows Indian date order. */
const toDmy = (s: string) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
/** DD/MM/YYYY -> YYYY-MM-DD, or '' if not a real date. */
const fromDmy = (s: string) => {
  const m = String(s || '').trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return '';
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isValidDate(iso) ? iso : '';
};
const NO_STAFF_KEY = '__none__';
const staffFilterKey = (r: HisabStaffRow) => (r.unassigned ? NO_STAFF_KEY : r.staffUserId || r.staffName);
const inr = (n: number | null | undefined) =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const emptyForm = (date: string): FormState => ({
  id: null,
  entryDate: date,
  entryType: 'INCOME',
  amount: '',
  category: '',
  description: '',
  staffName: '',
  staffUserId: null,
  paymentMode: 'Cash',
});

const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export default function DailyAccountsScreen() {
  const { user, hasPermission } = useAuth();
  const params = useLocalSearchParams<{ add?: string }>();
  const rawRole = user?.role as unknown;
  const roleUpper = String(
    (typeof rawRole === 'object' && rawRole ? (rawRole as { name?: string }).name : rawRole) || ''
  ).toUpperCase();
  const isSuperAdmin =
    roleUpper.includes('SUPER') || user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com';
  const isAdmin = roleUpper === 'ADMIN' || roleUpper.includes('ADMIN');
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'));
  const isAccountant = roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE');
  const byRole = isSuperAdmin || isAdmin || isManager || isAccountant;
  const canView = byRole || hasPermission('hisab.view');
  const canEdit = byRole || hasPermission('hisab.edit');
  // Everyone else's edits and deletes wait for a Manager or Admin
  const canApprove = isSuperAdmin || isAdmin || isManager;
  // "Hisab: add only" shows just the form: no entries, no totals
  const canAdd = canEdit || hasPermission('hisab.add');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [date, setDateState] = useState(todayIST());
  const [staffFilter, setStaffFilter] = useState<{ key: string; label: string } | null>(null);
  const setDate = (d: string) => {
    setDateState(d);
    setStaffFilter(null);
  };
  const staffKey = staffFilter?.key || '';
  const [summary, setSummary] = useState<HisabSummary | null>(null);
  const [items, setItems] = useState<HisabItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [staff, setStaff] = useState<Staff[]>([]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const insets = useSafeAreaInsets(); // keeps Save above the phone's navigation buttons
  const [form, setForm] = useState<FormState>(emptyForm(todayIST()));
  const [saving, setSaving] = useState(false);
  const [staffFocus, setStaffFocus] = useState(false);
  const [logKey, setLogKey] = useState(0);
  const [requests, setRequests] = useState<HisabRequest[]>([]);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const bumpLog = () => setLogKey((k) => k + 1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!canView && !canAdd) return;
    // All active staff (not just a manager's own team). Free text stays allowed.
    api
      .get<{ items?: { id?: string; name?: string }[] }>('/finance/daily-accounts/staff')
      .then((res) => {
        const list = res?.items || [];
        setStaff(list.filter((u) => u?.id && u.name).map((u) => ({ id: String(u.id), fullName: String(u.name) })));
      })
      .catch(() => setStaff([]));
  }, [canView, canAdd]);

  const fetchPage = useCallback(
    async (p: number) => {
      const qs = `date=${date}&page=${p}&pageSize=${PAGE_SIZE}${
        debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ''
      }${staffKey ? `&staff=${encodeURIComponent(staffKey)}` : ''}`;
      return api.get<{ items: HisabItem[]; total: number }>(`/finance/daily-accounts?${qs}`);
    },
    [date, debouncedSearch, staffKey]
  );

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const [list, sum, waiting] = await Promise.all([
        fetchPage(1),
        api.get<HisabSummary>(`/finance/daily-accounts/summary?date=${date}`),
        api.get<{ items?: HisabRequest[] }>('/finance/daily-accounts/requests').catch(() => null), // older server
      ]);
      setItems(list?.items || []);
      setTotal(list?.total || 0);
      setPage(1);
      setSummary(sum?.opening ? sum : null);
      setRequests(waiting?.items || []);
    } catch (err) {
      console.warn('Hisab load error:', err);
    } finally {
      setLoading(false);
    }
  }, [canView, date, fetchPage]);

  useEffect(() => {
    load();
  }, [load]);

  // Categories made by Admin / Manager (menu: Hisab Categories)
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    if (!canView && !canAdd) return;
    api.get<{ items: Category[] }>('/finance/daily-accounts/categories')
      .then((r) => setCategories(r?.items || []))
      .catch(() => setCategories([]));
  }, [canView, canAdd]);
  const typeCats = categories.filter((c) => c.type === 'BOTH' || c.type === form.entryType).map((c) => c.name);
  if (form.category && !typeCats.includes(form.category)) typeCats.unshift(form.category);

  const loadMore = async () => {
    if (loadingMore || items.length >= total) return;
    setLoadingMore(true);
    try {
      const res = await fetchPage(page + 1);
      setItems((prev) => [...prev, ...(res?.items || [])]);
      setPage(page + 1);
    } catch (err) {
      Alert.alert('Error', errMsg(err, 'Could not load more entries.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const openAdd = useCallback(() => {
    setForm(emptyForm(canView ? date : todayIST()));
    setSheetOpen(true);
  }, [canView, date]);

  // Home card "+ Add entry" deep-links here with ?add=1
  useEffect(() => {
    if (params.add === '1' && canAdd) openAdd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.add]);

  const openEdit = (item: HisabItem) => {
    setForm({
      id: item.id,
      entryDate: item.entryDate,
      entryType: item.entryType,
      amount: String(item.amount),
      category: item.category || '',
      description: item.description || '',
      staffName: item.staffName || '',
      staffUserId: item.staffUserId,
      paymentMode: item.paymentMode,
    });
    setSheetOpen(true);
  };

  const save = async () => {
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Required', 'Enter an amount greater than 0.');
      return;
    }
    if (!isValidDate(form.entryDate)) {
      Alert.alert('Invalid date', 'Pick a date (DD/MM/YYYY).');
      return;
    }
    if (form.entryDate > todayIST()) {
      Alert.alert('Invalid date', 'Date cannot be in the future.');
      return;
    }
    if (typeCats.length > 0 && !form.category) {
      Alert.alert('Required', 'Pick a category.');
      return;
    }
    setSaving(true);
    const payload = {
      entryDate: form.entryDate,
      entryType: form.entryType,
      amount,
      category: form.category,
      description: form.description.trim(),
      staffName: form.staffName.trim(),
      staffUserId: form.staffUserId,
      paymentMode: form.paymentMode,
    };
    try {
      const res = form.id
        ? await api.patch<{ pending?: boolean; message?: string }>('/finance/daily-accounts', { id: form.id, ...payload })
        : await api.post<{ pending?: boolean; message?: string }>('/finance/daily-accounts', payload);
      setSheetOpen(false);
      bumpLog();
      if (res?.pending) {
        Alert.alert('Sent for approval', res.message);
        load();
      } else if (!canView) {
        Alert.alert('Saved', 'Hisab entry recorded.');
      } else if (form.entryDate !== date) {
        setDate(form.entryDate);
      } else {
        load();
      }
    } catch (err) {
      Alert.alert('Error', errMsg(err, 'Failed to save entry.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: HisabItem) => {
    Alert.alert(
      canApprove ? 'Delete entry?' : 'Ask to delete?',
      `${item.entryType === 'EXPENSE' ? 'Expense' : 'Income'} of ${inr(item.amount)} ${canApprove ? 'will be deleted. This cannot be undone.' : 'will be deleted after a Manager or Admin approves.'}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: canApprove ? 'Delete' : 'Send',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete<{ pending?: boolean; message?: string }>(`/finance/daily-accounts?id=${encodeURIComponent(item.id)}`);
              if (res?.pending) Alert.alert('Sent for approval', res.message);
              bumpLog();
              load();
            } catch (err) {
              Alert.alert('Error', errMsg(err, 'Failed to delete entry.'));
            }
          },
        },
      ]
    );
  };

  const staffSuggestions = useMemo(() => {
    const q = form.staffName.trim().toLowerCase();
    if (!staffFocus) return [];
    return staff.filter((s) => !q || s.fullName.toLowerCase().includes(q)).slice(0, 6);
  }, [staff, form.staffName, staffFocus]);

  const isToday = date === todayIST();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <View style={styles.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={{ padding: 4 }} accessibilityLabel="Open menu">
          <Ionicons name="menu" size={24} color={C.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Hisab</Text>
          <Text style={styles.headerSub}>
            {canView ? `Hisab for ${toDmy(date)}` : 'Daily income & expense'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ padding: 14, paddingBottom: 95, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              load();
              bumpLog();
            }}
            tintColor={C.primary}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {!canView ? (
          <View style={styles.privateNoticeCard}>
            <Ionicons name={canAdd ? 'create-outline' : 'lock-closed'} size={26} color={C.muted} />
            <Text style={styles.privateTitle}>{canAdd ? 'Add only' : 'No access'}</Text>
            <Text style={styles.privateDesc}>
              {canAdd
                ? 'Tap Add to save a Hisab entry. Only Admin, Manager and Accountant can see entries.'
                : 'Hisab is private. Only Admin, Manager and Accountant can see it.'}
            </Text>
          </View>
        ) : (
          <>
            {/* Date selector */}
            <View style={styles.dateRow}>
              <Pressable style={styles.dateArrow} onPress={() => setDate(shiftDate(date, -1))} accessibilityLabel="Previous day">
                <Ionicons name="chevron-back" size={18} color={C.ink} />
              </Pressable>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={styles.dateText}>{toDmy(date)}</Text>
                <Text style={styles.dateSub}>{isToday ? 'Today' : 'Past day'}</Text>
              </View>
              <Pressable
                style={[styles.dateArrow, isToday && { opacity: 0.35 }]}
                disabled={isToday}
                onPress={() => setDate(shiftDate(date, 1))}
                accessibilityLabel="Next day"
              >
                <Ionicons name="chevron-forward" size={18} color={C.ink} />
              </Pressable>
              {!isToday && (
                <Pressable style={styles.todayBtn} onPress={() => setDate(todayIST())}>
                  <Text style={styles.todayBtnText}>Today</Text>
                </Pressable>
              )}
            </View>

            {/* Summary */}
            <View style={styles.summaryGrid}>
              {(
                [
                  ['opening', 'Opening (carried forward)', C.ink],
                  ['income', 'Total Income', C.green],
                  ['expense', 'Total Expense', C.red],
                  ['closing', 'Net Balance Now', C.primary],
                ] as const
              ).map(([key, label, color]) => {
                const b = summary?.[key];
                return (
                  <View key={key} style={styles.summaryBox}>
                    <Text style={styles.summaryLbl}>{label}</Text>
                    <Text style={[styles.summaryVal, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                      {b ? inr(b.total) : '—'}
                    </Text>
                    <Text style={styles.summarySplit} numberOfLines={1}>Cash {b ? inr(b.cash) : '—'}</Text>
                    <Text style={styles.summarySplit} numberOfLines={1}>Online {b ? inr(b.online) : '—'}</Text>
                    {b && b.other !== 0 ? (
                      <Text style={[styles.summarySplit, { color: '#94A3B8' }]} numberOfLines={1}>Other {inr(b.other)}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <HisabApprovals items={requests} canApprove={canApprove} onDone={() => { bumpLog(); load(); }} />

            {/* Staff-wise (tap a staff to filter the day's list) */}
            {summary ? (
              <View style={styles.card}>
                <View style={styles.staffHead}>
                  <Text style={styles.staffTitle}>Staff-wise</Text>
                  {staffFilter ? (
                    <Pressable onPress={() => setStaffFilter(null)} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.staffClear}>Show all</Text>
                    </Pressable>
                  ) : null}
                </View>
                {(summary.byStaff || []).length === 0 ? (
                  <Text style={styles.staffEmpty}>No entries for this date.</Text>
                ) : (
                  (summary.byStaff || []).map((r) => {
                    const key = staffFilterKey(r);
                    const active = key === staffKey;
                    return (
                      <Pressable
                        key={key}
                        style={[styles.staffRow, active && styles.staffRowActive]}
                        onPress={() => setStaffFilter(active ? null : { key, label: r.staffName })}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${r.staffName}: income ${inr(r.income.total)}, expense ${inr(r.expense.total)}`}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.staffName, r.unassigned && { color: '#94A3B8', fontStyle: 'italic' }]}
                            numberOfLines={1}
                          >
                            {r.staffName}
                          </Text>
                          <Text style={styles.staffSplit} numberOfLines={1}>
                            In {inr(r.income.total)} (C {inr(r.income.cash)} · O {inr(r.income.online)})
                          </Text>
                          <Text style={styles.staffSplit} numberOfLines={1}>
                            Out {inr(r.expense.total)} (C {inr(r.expense.cash)} · O {inr(r.expense.online)})
                          </Text>
                        </View>
                        <Text style={[styles.staffNet, { color: r.net < 0 ? C.red : C.primary }]}>{inr(r.net)}</Text>
                        <Ionicons name={active ? 'close-circle' : 'chevron-forward'} size={16} color={active ? C.primary : '#94A3B8'} />
                      </Pressable>
                    );
                  })
                )}
              </View>
            ) : null}

            {staffFilter ? (
              <Pressable style={styles.filterChip} onPress={() => setStaffFilter(null)} accessibilityRole="button">
                <Text style={styles.filterChipText}>Staff: {staffFilter.label}</Text>
                <Ionicons name="close" size={14} color={C.primary} />
              </Pressable>
            ) : null}

            {/* Search */}
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={15} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search description, staff..."
                placeholderTextColor="#94A3B8"
              />
            </View>

            {/* List */}
            {loading && items.length === 0 ? (
              <ActivityIndicator color={C.primary} style={{ marginTop: 20 }} />
            ) : items.length === 0 ? (
              <Text style={styles.emptyText}>No entries for this date.</Text>
            ) : (
              items.map((item) => {
                const isExp = item.entryType === 'EXPENSE';
                const waiting = requests.find((r) => r.entryId === item.id);
                const title = item.description || item.note || item.gadiNumber || item.category || (isExp ? 'Expense' : 'Income');
                const sub = [item.gadiNumber && item.gadiNumber !== title ? item.gadiNumber : '', item.description ? item.note : '']
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <View key={item.id} style={styles.ledgerCard}>
                    <View style={styles.ledgerTop}>
                      <View style={[styles.typeDot, { backgroundColor: isExp ? '#FFE4E6' : '#D1FAE5' }]}>
                        <Ionicons name={isExp ? 'arrow-up' : 'arrow-down'} size={14} color={isExp ? C.red : C.green} />
                      </View>
                      <View style={{ flex: 1 }}>
                        {item.category && item.category !== title ? <Text style={styles.catTag}>{item.category}</Text> : null}
                        <Text style={styles.ledgerTitle} numberOfLines={2}>{title}</Text>
                        {waiting ? <Text style={styles.waitingText}>{waiting.action === 'delete' ? 'Delete' : 'Edit'} waiting for approval</Text> : null}
                        {sub ? <Text style={styles.ledgerDesc}>{sub}</Text> : null}
                      </View>
                      <Text style={[styles.ledgerAmt, { color: isExp ? C.red : C.green }]}>
                        {isExp ? '−' : '+'}
                        {inr(item.amount)}
                      </Text>
                    </View>
                    <View style={styles.ledgerFooter}>
                      <View style={styles.ledgerModePill}>
                        <Text style={styles.ledgerModeText}>{item.paymentMode}</Text>
                      </View>
                      <Text style={styles.ledgerMeta} numberOfLines={1}>
                        {item.staffName ? `${item.staffName} • ` : ''}by {item.createdByName || 'Staff'}
                      </Text>
                      <Pressable style={styles.iconBtn} onPress={() => setHistoryId(item.id)} accessibilityLabel="Entry history">
                        <Ionicons name="time-outline" size={15} color={C.primary} />
                      </Pressable>
                      {canEdit && <Pressable style={styles.iconBtn} onPress={() => openEdit(item)} accessibilityLabel="Edit entry">
                        <Ionicons name="create-outline" size={15} color={C.primary} />
                      </Pressable>}
                      {canEdit && <Pressable
                        style={[styles.iconBtn, { backgroundColor: '#FFF1F2' }]}
                        onPress={() => confirmDelete(item)}
                        accessibilityLabel="Delete entry"
                      >
                        <Ionicons name="trash-outline" size={15} color={C.red} />
                      </Pressable>}
                    </View>
                  </View>
                );
              })
            )}
            {items.length < total && (
              <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
                {loadingMore ? (
                  <ActivityIndicator color={C.primary} size="small" />
                ) : (
                  <Text style={styles.moreBtnText}>Load more ({total - items.length})</Text>
                )}
              </Pressable>
            )}

            <HisabChangeLog date={date} refreshKey={logKey} />
          </>
        )}
      </ScrollView>

      {/* Entry form bottom sheet */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.modalOverlay} onPress={() => setSheetOpen(false)}>
            <Pressable style={[styles.sheet, { paddingBottom: insets.bottom }]} onPress={(e) => e.stopPropagation()}>
              <View style={styles.sheetHandle} />
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={styles.cardTitle}>{form.id ? 'Edit Hisab Entry' : 'New Hisab Entry'}</Text>
                  {form.id ? (
                    <Pressable
                      style={styles.historyLink}
                      onPress={() => {
                        const id = form.id;
                        setSheetOpen(false);
                        setHistoryId(id);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Entry history"
                    >
                      <Ionicons name="time-outline" size={14} color={C.primary} />
                      <Text style={styles.historyLinkText}>History</Text>
                    </Pressable>
                  ) : null}
                </View>

                <DatePickerSelector
                  label="Date *"
                  value={toDmy(form.entryDate)}
                  format="DD/MM/YYYY"
                  placeholder="DD/MM/YYYY"
                  minYear={2020}
                  maxYear={Number(todayIST().slice(0, 4))}
                  onChange={(dmy) => {
                    const iso = fromDmy(dmy);
                    if (!iso) return;
                    if (iso > todayIST()) {
                      Alert.alert('Invalid date', 'Date cannot be in the future.');
                      return;
                    }
                    setForm((f) => ({ ...f, entryDate: iso }));
                  }}
                />

                <Text style={styles.label}>Type *</Text>
                <View style={styles.modeRow}>
                  {(['INCOME', 'EXPENSE'] as const).map((t) => {
                    const active = form.entryType === t;
                    return (
                      <Pressable
                        key={t}
                        style={[styles.modeChip, active && { backgroundColor: t === 'INCOME' ? C.green : C.red, borderColor: t === 'INCOME' ? C.green : C.red }]}
                        onPress={() => {
                          const ok = categories.some((c) => c.name === form.category && (c.type === 'BOTH' || c.type === t));
                          setForm({ ...form, entryType: t, category: ok ? form.category : '' });
                        }}
                      >
                        <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                          {t === 'INCOME' ? 'Income' : 'Expense'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>Amount (₹) *</Text>
                <TextInput
                  style={styles.input}
                  value={form.amount}
                  onChangeText={(v) => setForm({ ...form, amount: v.replace(/[^0-9.]/g, '') })}
                  placeholder="e.g. 1500"
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                />

                <Text style={styles.label}>Payment Mode *</Text>
                <View style={styles.modeRow}>
                  {(['Cash', 'Online', 'Other'] as const).map((m) => (
                    <Pressable
                      key={m}
                      style={[styles.modeChip, form.paymentMode === m && styles.modeChipActive]}
                      onPress={() => setForm({ ...form, paymentMode: m })}
                    >
                      <Text style={[styles.modeChipText, form.paymentMode === m && styles.modeChipTextActive]}>{m}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Category{typeCats.length > 0 ? ' *' : ''}</Text>
                {typeCats.length === 0 ? (
                  <Text style={styles.catEmpty}>No categories yet. Admin or Manager can add them in the menu: Hisab Categories.</Text>
                ) : (
                  <View style={styles.catWrap}>
                    {typeCats.map((n) => {
                      const on = form.category === n;
                      return (
                        <Pressable
                          key={n}
                          style={[styles.catChip, on && styles.modeChipActive]}
                          onPress={() => setForm({ ...form, category: on ? '' : n })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                        >
                          <Text style={[styles.modeChipText, on && styles.modeChipTextActive]}>{n}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                <Text style={styles.label}>Staff Name</Text>
                <TextInput
                  style={styles.input}
                  value={form.staffName}
                  onChangeText={(v) => {
                    const match = staff.find((s) => s.fullName.toLowerCase() === v.trim().toLowerCase());
                    setForm({ ...form, staffName: v, staffUserId: match?.id || null });
                  }}
                  onFocus={() => setStaffFocus(true)}
                  onBlur={() => setTimeout(() => setStaffFocus(false), 150)}
                  placeholder="Pick or type a name"
                  placeholderTextColor="#94A3B8"
                />
                {staffSuggestions.length > 0 && (
                  <View style={styles.suggestBox}>
                    {staffSuggestions.map((s) => (
                      <Pressable
                        key={s.id}
                        style={styles.suggestItem}
                        onPress={() => {
                          setForm({ ...form, staffName: s.fullName, staffUserId: s.id });
                          setStaffFocus(false);
                        }}
                      >
                        <Ionicons name="person-outline" size={13} color={C.muted} />
                        <Text style={styles.suggestText}>{s.fullName}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                <Text style={styles.label}>Description</Text>
                <TextInput
                  style={[styles.input, { minHeight: 60, textAlignVertical: 'top' }]}
                  value={form.description}
                  onChangeText={(v) => setForm({ ...form, description: v })}
                  placeholder="What is this for?"
                  placeholderTextColor="#94A3B8"
                  multiline
                />

                <Pressable style={[styles.submitBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitBtnText}>{!form.id ? 'Save Entry' : canApprove ? 'Save Changes' : 'Send for Approval'}</Text>
                  )}
                </Pressable>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {canView && (
        <HisabEntryHistorySheet entryId={historyId} refreshKey={logKey} onClose={() => setHistoryId(null)} />
      )}

      {/* Floating Add button (bottom right, above the footer) */}
      {canAdd && (
        <Pressable
          style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.95 }] }]}
          onPress={openAdd}
          accessibilityRole="button"
          accessibilityLabel="Add Hisab entry"
        >
          <Ionicons name="add" size={26} color="#FFFFFF" />
          <Text style={styles.fabText}>Add</Text>
        </Pressable>
      )}

      <AppFooter active="home" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    gap: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: C.ink },
  headerSub: { fontSize: 11, color: C.muted, fontWeight: '600' },
  headerAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  headerAddText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.primary,
    paddingHorizontal: 18,
    height: 54,
    borderRadius: 27,
    shadowColor: '#0F172A',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  scroll: { flex: 1, backgroundColor: '#F8FAFC' },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 10,
  },
  dateArrow: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateText: { fontSize: 15, fontWeight: '900', color: C.ink },
  dateSub: { fontSize: 10, fontWeight: '700', color: C.muted },
  todayBtn: { backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  todayBtnText: { color: C.primary, fontWeight: '800', fontSize: 12 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryBox: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  summaryLbl: { fontSize: 10, fontWeight: '800', color: C.muted, textTransform: 'uppercase' },
  summaryVal: { fontSize: 18, fontWeight: '900', marginTop: 2, marginBottom: 4 },
  summarySplit: { fontSize: 11, fontWeight: '700', color: '#334155' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: C.ink },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: '900', color: C.ink, marginBottom: 4 },
  label: { fontSize: 11, fontWeight: '800', color: '#475569', textTransform: 'uppercase', marginTop: 4 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '600',
    color: C.ink,
  },
  modeRow: { flexDirection: 'row', gap: 8 },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: C.border },
  catEmpty: { fontSize: 12, color: '#94A3B8' },
  catTag: { alignSelf: 'flex-start', fontSize: 10, fontWeight: '800', color: '#B45309', backgroundColor: '#FFFBEB', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, marginBottom: 2, overflow: 'hidden' },
  modeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
  },
  modeChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  modeChipText: { fontSize: 13, fontWeight: '800', color: '#475569' },
  modeChipTextActive: { color: '#FFFFFF' },
  suggestBox: { borderWidth: 1, borderColor: C.border, borderRadius: 10, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  suggestItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestText: { fontSize: 13, fontWeight: '600', color: C.ink },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 8,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  privateNoticeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    gap: 6,
  },
  privateTitle: { fontSize: 14, fontWeight: '900', color: C.ink },
  privateDesc: { fontSize: 12, color: C.muted, textAlign: 'center', lineHeight: 18 },
  emptyText: { textAlign: 'center', color: '#94A3B8', fontWeight: '700', marginTop: 16 },
  ledgerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
    gap: 6,
  },
  ledgerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  typeDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  ledgerTitle: { fontSize: 14, fontWeight: '800', color: C.ink },
  ledgerDesc: { fontSize: 11, color: C.muted, marginTop: 1 },
  ledgerAmt: { fontSize: 15, fontWeight: '900' },
  ledgerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  ledgerModePill: { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  ledgerModeText: { fontSize: 10, fontWeight: '800', color: C.primary },
  ledgerMeta: { flex: 1, fontSize: 10, color: '#94A3B8', fontWeight: '600' },
  waitingText: { fontSize: 12, fontWeight: '800', color: '#B45309' },
  iconBtn: { backgroundColor: '#EFF6FF', padding: 6, borderRadius: 8 },
  moreBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  moreBtnText: { color: C.primary, fontWeight: '800', fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '90%',
  },
  staffHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  staffTitle: { fontSize: 14, fontWeight: '900', color: C.ink },
  staffClear: { color: C.primary, fontWeight: '800', fontSize: 12 },
  staffEmpty: { color: '#94A3B8', fontWeight: '700', fontSize: 12 },
  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  staffRowActive: { backgroundColor: '#EFF6FF', borderTopColor: '#EFF6FF' },
  staffName: { fontSize: 13, fontWeight: '800', color: C.ink },
  staffSplit: { fontSize: 11, fontWeight: '600', color: C.muted },
  staffNet: { fontSize: 14, fontWeight: '900' },
  filterChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: { color: C.primary, fontWeight: '800', fontSize: 12 },
  historyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  historyLinkText: { color: C.primary, fontWeight: '800', fontSize: 12 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1', marginBottom: 10 },
});
