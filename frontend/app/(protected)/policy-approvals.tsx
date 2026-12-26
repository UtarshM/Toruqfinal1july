import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
  ScrollView,
  StatusBar,
  Image,
  Switch,
  Clipboard
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { decode } from 'base64-arraybuffer';

import { api } from '../../src/utils/api';
import { supabase } from '../../src/lib/supabase';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/utils/theme';
import { useAuth } from '../../src/context/AuthContext';
import { useCacheStore } from '../../src/store/cacheStore';
import AppFooter from '../../src/components/AppFooter';
import LeadPolicySubmissionModal, { formatToDateMonthYear } from '../../src/components/LeadPolicySubmissionModal';
import PolicyCheckSheet from '../../src/components/PolicyCheckSheet';
import { policyFormSections } from '../../src/utils/policyFormRows';
import { saveFileToDevice } from '../../src/utils/fileSaver';

import { BASE_URL } from '../../src/utils/api';
const LIVE_BASE_URL = BASE_URL;

const resolveMediaUrl = (url: string) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${LIVE_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

const OUTSIDE_KEY = '/manager/policy-check?outside=1';

type TabKey = 'Pending_Review' | 'Approved' | 'Issued' | 'Reverted' | 'all';

interface TabItem {
  key: TabKey;
  label: string;
}

const TABS: TabItem[] = [
  { key: 'Pending_Review', label: 'Pending Review' },
  { key: 'Approved', label: 'Approved' },
  { key: 'Issued', label: 'Policy Issued' },
  { key: 'Reverted', label: 'Reverted' },
  { key: 'all', label: 'All Submissions' },
];

const DOCUMENT_CATEGORIES: Record<string, string> = {
  IMP_DATE_SS: 'IMP Date Msg SS',
  NCB_CONFIRMATION_SS: 'NCB Confirmation SS',
  PAN_CARD: 'PAN Card',
  PREVIOUS_POLICY: 'Previous Policy',
  QUOTATION: 'Quotation',
  RC_BOOK: 'RC Book',
  VEHICLE_PHOTO: 'Vehicle Photo',
  rc_book: 'RC Book',
  previous_policy: 'Previous Policy',
  pan_card: 'PAN Card',
  vehicle_photo: 'Vehicle Photo',
  ncb_confirmation: 'NCB Confirmation',
  quotation_copy: 'Quotation',
  imp_date_message: 'IMP Date Msg SS',
  INSPECTION_REPORT: 'Inspection Report',
  AMOUNT_DUE_DATE_SS: 'Amount & Due Date Confirmation Screenshot',
  inspection_report: 'Inspection Report',
  amount_due_date_ss: 'Amount & Due Date Confirmation Screenshot',
};

// Same list as COMPANY_CATEGORIES in the server's compile-pdf route
const COMPANY_CATEGORIES = ['RC_BOOK', 'QUOTATION', 'PREVIOUS_POLICY', 'PAN_CARD', 'AADHAAR_CARD', 'GST_CERTIFICATE', 'CHEQUE_PHOTO', 'INSPECTION_REPORT'];

export default function PolicyApprovalsScreen() {
  const router = useRouter();
  const { user, hasPermission } = useAuth();
  const roleUpper = user?.role?.toUpperCase() || '';
  const isManagerOrAdmin = !roleUpper.includes('HR') && (roleUpper.includes('MANAGER') || roleUpper.includes('ADMIN') || roleUpper.includes('SUPER'));
  // Staff given "Can approve policies" check, approve and revert other people's forms; they never issue
  const isApprover = hasPermission('policy.approve') && !roleUpper.includes('HR');
  const canIssue = isManagerOrAdmin || hasPermission('policy.issue');
  const canReview = (item: any) => isManagerOrAdmin || (isApprover && item.assignee?.id !== user?.id);

  // Staff given only "Policy Check" fill the check form and nothing else
  const canCheck = (item: any) => canReview(item) || (hasPermission('policy.check') && !roleUpper.includes('HR') && item.assignee?.id !== user?.id);

  const [activeTab, setActiveTab] = useState<TabKey>('Pending_Review');
  // Same screen opened from the menu tab "Policy Check": every submitted form of all staff, still-to-check first
  const [checkOnly] = useState(usePathname().endsWith('/policy-check'));
  // The two lists differ for staff with only "Policy Check", so each keeps its own copy
  const LIST_CACHE_KEY = checkOnly ? '/manager/submissions?check=1' : '/manager/submissions';

  const copyToClipboard = (val: string, label: string) => {
    if (!val || val === 'N/A') return;
    Clipboard.setString(val);
    Alert.alert('Copied ✅', `"${val}" (${label}) copied to clipboard.`);
  };
  const [search, setSearch] = useState('');
  // The last list shows at once while a fresh one loads
  const items: any[] | undefined = useCacheStore((s) => s.cache[LIST_CACHE_KEY]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [approveItem, setApproveItem] = useState<any>(null);
  const [approving, setApproving] = useState(false);
  const [expandedLeadIds, setExpandedLeadIds] = useState<Record<string, boolean>>({});

  // Full Policy Edit Modal
  const [selectedLeadModal, setSelectedLeadModal] = useState<any>(null);

  // Single PDF Compilation State
  const [compilingLeadId, setCompilingLeadId] = useState<string | null>(null);

  // Revert Modal State
  const [revertItem, setRevertItem] = useState<any>(null);
  const [revertReason, setRevertReason] = useState('');
  const [reverting, setReverting] = useState(false);

  const [checkLeadId, setCheckLeadId] = useState<string | null>(null);
  // Policy Check tab: policies that were never filled in the app, checked with the + button
  const [showOutside, setShowOutside] = useState(false);
  const outside: any[] | undefined = useCacheStore((s) => s.cache[OUTSIDE_KEY]);
  const outsideList = (outside || []).filter((c) => `${c.clientName} ${c.regNo} ${c.category} ${c.by}`.toLowerCase().includes(search.trim().toLowerCase()));

  // Issue Policy Modal State
  const [issueItem, setIssueItem] = useState<any>(null);
  const [policyNo, setPolicyNo] = useState('');
  const [provider, setProvider] = useState('DIGIT');
  const [policyType, setPolicyType] = useState('FULL');
  const [premium, setPremium] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [visibleToSales, setVisibleToSales] = useState(true);
  const [attachingLeadId, setAttachingLeadId] = useState<string | null>(null);
  const [pickedPolicyFile, setPickedPolicyFile] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [issuing, setIssuing] = useState(false);

  const toggleExpand = (id: string) => {
    setExpandedLeadIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const loadSubmissions = useCallback(async () => {
    try {
      // The server decides whose forms this person may see (Manager and Admin: all staff)
      const res = await api.get<any>(LIST_CACHE_KEY);
      useCacheStore.getState().setCache(LIST_CACHE_KEY, res?.submissions || []);
      if (checkOnly) useCacheStore.getState().setCache(OUTSIDE_KEY, (await api.get<any>(OUTSIDE_KEY))?.checks || []);
      setLoadError('');
    } catch (e: any) {
      setLoadError(e?.message || 'Please check your internet and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Show a decision at once; the reload that follows brings the server's own copy
  const markStatus = (leadId: string, change: Record<string, any>) => {
    const { cache, setCache } = useCacheStore.getState();
    const list: any[] = cache[LIST_CACHE_KEY] || [];
    setCache(LIST_CACHE_KEY, list.map((i) => (i.leadId === leadId ? { ...i, submission: { ...i.submission, ...change } } : i)));
  };

  // Tabs and search work on the loaded list, without asking the server again
  const submissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (items || []).filter((item: any) => {
      const sub = item.submission || {};
      const st = sub.status || 'Draft';
      if (checkOnly) {
        if (!['Pending_Review', 'Documents_Approved', 'Approved', 'Policy_Issued'].includes(st) || !canCheck(item)) return false;
      } else if (activeTab === 'Pending_Review' && st !== 'Pending_Review') return false;
      if (!checkOnly && activeTab === 'Approved' && st !== 'Approved' && st !== 'Documents_Approved') return false;
      if (!checkOnly && activeTab === 'Issued' && st !== 'Issued' && st !== 'Policy_Issued') return false;
      if (!checkOnly && activeTab === 'Reverted' && st !== 'Reverted') return false;
      if (!q) return true;
      return [item.clientName, item.vehicleNo, item.clientPhone, item.assignee?.fullName || sub.salesPersonName]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
    if (!checkOnly) return list;
    // Still to check first (those with a policy PDF on top), then problems, then checked
    const order: Record<string, number> = { PENDING: 0, PROBLEM: 2, CHECKED: 3 };
    const rank = (i: any) => {
      const r = i.policyCheck?.result || 'PENDING';
      return r === 'PENDING' && !i.submission?.issuedPolicyPdfUrl ? 1 : order[r];
    };
    return list.sort((a: any, b: any) => rank(a) - rank(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, activeTab, search, checkOnly, isManagerOrAdmin, isApprover, user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadSubmissions();
    }, [loadSubmissions])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSubmissions();
    setRefreshing(false);
  };

  const previewPdf = async (url: string) => {
    if (!url) return;
    const fullUrl = resolveMediaUrl(url);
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

  const downloadPdf = async (url: string, vehicleNo: string, prefix: string) => {
    if (!url) return;
    const fullUrl = resolveMediaUrl(url);
    try {
      const cleanReg = (vehicleNo || 'lead').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${prefix}_${cleanReg}_${Date.now()}.pdf`;
      const localUri = `${FileSystem.documentDirectory}${filename}`;

      const downloadResult = await FileSystem.downloadAsync(fullUrl, localUri);
      if (downloadResult.status !== 200) throw new Error('Download failed');

      await saveFileToDevice(localUri, filename, 'application/pdf');
    } catch (e: any) {
      Alert.alert('Download Error', e.message || 'Could not download PDF');
    }
  };

  const handleCompileOnDemand = async (item: any) => {
    const sub = item.submission || {};
    const docs = sub.documents || [];
    if (docs.length === 0) {
      // Prompt user to open edit form and upload docs
      setSelectedLeadModal(item);
      return;
    }

    setCompilingLeadId(item.leadId);
    try {
      const res = await api.post<any>(`/leads/${item.leadId}/policy-submission/compile-pdf`, {}, 65000);
      if (!res?.compiledPdfUrl) throw new Error('Could not create the PDF. Please try again.');
      loadSubmissions();
      if (res.skipped?.length) Alert.alert('Some files are missing', `These files could not be read and are not in the PDF:\n\n• ${res.skipped.join('\n• ')}`);
      // Both buttons now show on the card; open the one that was missing
      previewPdf((sub.compiledPdfUrl && res.companyPdfUrl) || res.compiledPdfUrl);
    } catch (compileErr: any) {
      Alert.alert('Compilation Error', compileErr.message || 'Could not compile Single PDF');
    } finally {
      setCompilingLeadId(null);
    }
  };

  const handleApprove = async () => {
    if (!approveItem || approving) return;
    setApproving(true);
    try {
      await api.post('/manager/submissions', { leadId: approveItem.leadId, action: 'APPROVE' });
      markStatus(approveItem.leadId, { status: 'Documents_Approved' });
      const name = approveItem.clientName;
      setApproveItem(null);
      Alert.alert('Approved ✓', `The policy form of ${name} is approved. The staff member has been informed.`);
    } catch (e: any) {
      setApproveItem(null);
      Alert.alert('Not approved', e?.message || 'Could not approve. Please try again.');
    } finally {
      setApproving(false);
      loadSubmissions();
    }
  };

  const handleConfirmRevert = async () => {
    if (!revertItem || reverting) return;
    const reason = revertReason.trim();
    if (!reason) {
      Alert.alert('Reason Required', 'Please write why this form is being sent back.');
      return;
    }

    setReverting(true);
    try {
      await api.post('/manager/submissions', { leadId: revertItem.leadId, action: 'REVERT', revertReason: reason });
      markStatus(revertItem.leadId, { status: 'Reverted', revertReason: reason });
      setRevertItem(null);
      setRevertReason('');
      Alert.alert('Reverted', 'The form was sent back to the staff member with your reason.');
      loadSubmissions();
    } catch (e: any) {
      Alert.alert('Not reverted', e?.message || 'Could not revert. Please try again.');
    } finally {
      setReverting(false);
    }
  };

  const handlePickPolicyDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        setPickedPolicyFile({
          uri: file.uri,
          name: file.name,
          type: file.mimeType || 'application/pdf'
        });
      }
    } catch (e: any) {
      Alert.alert('File Picker Error', e.message || 'Could not pick document');
    }
  };

  const uploadPolicyFile = async (leadId: string, file: { uri: string; name: string; type: string }): Promise<string> => {
    const base64Data = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
    const ext = file.name.split('.').pop() || 'pdf';
    const storagePath = `lead-documents/${leadId}/issued_company_policy_${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('documents')
      .upload(storagePath, decode(base64Data), { contentType: file.type || 'application/pdf', upsert: true });
    if (uploadErr) throw new Error(`The policy file could not be uploaded: ${uploadErr.message}`);
    return supabase.storage.from('documents').getPublicUrl(storagePath).data.publicUrl;
  };

  // Policy issued earlier without its PDF: add only the file, dates and amounts stay as they are
  const handleAttachPolicyPdf = async (item: any) => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
      const file = res.canceled ? null : res.assets?.[0];
      if (!file) return;
      setAttachingLeadId(item.leadId);
      const url = await uploadPolicyFile(item.leadId, { uri: file.uri, name: file.name, type: file.mimeType || 'application/pdf' });
      await api.post('/manager/submissions', { leadId: item.leadId, action: 'ATTACH_POLICY_PDF', issuedPolicyPdfUrl: url });
      markStatus(item.leadId, { issuedPolicyPdfUrl: url });
      Alert.alert('Policy PDF added', 'It now shows in Policies PDF.');
      loadSubmissions();
    } catch (e: any) {
      Alert.alert('Policy PDF not added', e?.message || 'Please try again.');
    } finally {
      setAttachingLeadId(null);
    }
  };

  const handleConfirmIssueAndUploadPolicy = async () => {
    if (!issueItem) return;
    if (!policyNo.trim()) {
      Alert.alert('Policy Number Required', 'Please enter the issued Policy Number.');
      return;
    }

    setIssuing(true);
    try {
      const pNo = policyNo.trim();
      const prov = provider.trim() || 'Go Digit';
      const prem = parseFloat(premium) || 0;
      const paid = parseFloat(paidAmount) || prem;
      const sub = issueItem.submission || {};
      const formData = sub.formData || {};
      let issuedPdfUrl: string | null = null;

      // Upload policy file if attached
      if (pickedPolicyFile) {
        issuedPdfUrl = await uploadPolicyFile(issueItem.leadId, pickedPolicyFile);
      }

      // The server creates the policy, payment entry, renewal and monthly sheet row together
      await api.post<any>('/manager/submissions', {
        leadId: issueItem.leadId,
        action: issuedPdfUrl ? 'UPLOAD_ISSUED_POLICY' : 'ISSUE_POLICY',
        policyNumber: pNo,
        provider: prov,
        policyType: policyType || formData.policyType || 'Comprehensive',
        totalPremium: prem,
        paidAmount: paid,
        pendingAmount: Math.max(0, prem - paid),
        paymentMode: formData.paymentMode || 'Cash',
        issuedPolicyPdfUrl: issuedPdfUrl,
        visibleToSalesPerson: visibleToSales,
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString()
      });

      Alert.alert('Policy Issued Successfully! 🎉', `Policy #${pNo} recorded and saved to renewals.${issuedPdfUrl ? '' : ' The policy PDF is not attached yet: add it from the Policy Issued tab.'}`);
      setIssueItem(null);
      setPolicyNo('');
      setPremium('');
      setPaidAmount('');
      setVisibleToSales(true);
      setPickedPolicyFile(null);
      loadSubmissions();
    } catch (err: any) {
      Alert.alert('Policy not issued', err?.message || 'Could not issue policy');
    } finally {
      setIssuing(false);
    }
  };

  const getStatusBadge = (st: string) => {
    switch (st) {
      case 'Pending_Review':
        return { label: 'PENDING REVIEW', bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' };
      case 'Approved':
      case 'Documents_Approved':
        return { label: 'DOCS APPROVED', bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' };
      case 'Issued':
      case 'Policy_Issued':
        return { label: 'POLICY ISSUED', bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' };
      case 'Reverted':
        return { label: 'REVERTED', bg: '#FFF1F2', text: '#E11D48', border: '#FECDD3' };
      default:
        return { label: 'DRAFT', bg: '#F1F5F9', text: '#64748B', border: '#E2E8F0' };
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Top Header */}
      <View style={styles.headerBar}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={Colors.text} />
        </Pressable>
        <View style={{ flex: 1, paddingHorizontal: 4 }}>
          <Text style={styles.headerTitle}>{checkOnly ? 'Policy Check' : 'Policies To Be Done'}</Text>
          <Text style={styles.headerSubtitle}>{checkOnly ? 'Submitted forms of all staff' : 'Manager Verification & Issuance'}</Text>
        </View>
        <Pressable onPress={onRefresh} style={styles.iconBtn}>
          <Ionicons name="refresh" size={20} color={Colors.primary} />
        </Pressable>
      </View>

      {/* Search Input */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={18} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search client, vehicle no, sales agent..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color="#94A3B8" />
          </Pressable>
        )}
      </View>

      {/* Modern Filter Chips */}
      {!checkOnly && <View style={styles.filterContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {TABS.map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.filterChip, isActive && styles.filterChipActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>}

      {checkOnly && (
        <View style={styles.outsideTabs}>
          {([[false, 'App forms', submissions.length], [true, 'Not in app', outsideList.length]] as const).map(([key, label, count]) => (
            <Pressable key={label} style={[styles.filterChip, showOutside === key && styles.filterChipActive]} onPress={() => setShowOutside(key)}
              accessibilityRole="button" accessibilityState={{ selected: showOutside === key }}>
              <Text style={[styles.filterChipText, showOutside === key && styles.filterChipTextActive]}>{label} ({count})</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Main Submissions List */}
      {showOutside ? (
        <FlatList
          data={outsideList}
          keyExtractor={(c) => c.leadId}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyView}>
              <Text style={styles.emptyTitle}>{loadError ? 'Could not load the list' : outside ? 'No policies here' : 'Loading…'}</Text>
              <Text style={styles.emptySubtitle}>
                {loadError ? `${loadError} Tap refresh to try again.` : search ? 'No policy matched your search.' : 'Tap + Policy Check Form to check a policy that was not filled in the app.'}
              </Text>
            </View>
          }
          renderItem={({ item: c }) => (
            <View style={styles.modernCard}>
              <Text style={styles.cardClientName} numberOfLines={1}>{c.clientName || c.regNo}</Text>
              <Text style={styles.outsideText}>{c.regNo} · {c.category}</Text>
              <Text style={[styles.checkLabel, { color: c.result === 'CHECKED' ? '#047857' : '#E11D48' }]}>
                {c.result === 'CHECKED' ? 'Policy check: Checked' : `Policy check: Problem found (${c.problems})`}
              </Text>
              <Text style={styles.outsideText}>By {c.by} on {formatToDateMonthYear(new Date(c.at))}</Text>
              <View style={styles.actionToolbar}>
                <Pressable style={[styles.toolBtn, styles.issueToolBtn]} onPress={() => setCheckLeadId(c.leadId)}>
                  <Ionicons name="checkbox-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.issueToolBtnText}>Policy Check</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      ) : loading && !items ? (
        <View style={styles.centerView}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading submissions...</Text>
        </View>
      ) : (
        <FlatList
          data={submissions}
          keyExtractor={item => item.leadId}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyView}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="shield-checkmark-outline" size={40} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>{loadError ? 'Could not load the forms' : 'No Submissions Found'}</Text>
              <Text style={styles.emptySubtitle}>
                {loadError ? `${loadError} Tap refresh to try again.` : search ? 'No results matched your search query.' : checkOnly ? 'No submitted policy forms.' : 'No submissions found in this tab.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const sub = item.submission || {};
            const formData = sub.formData || {};
            const docs = sub.documents || [];
            const st = sub.status || 'Draft';
            const badge = getStatusBadge(st);
            const hasPdf = !!sub.compiledPdfUrl;
            const hasIssuedPdf = !!sub.issuedPolicyPdfUrl;
            const salesName = item.assignee?.fullName || sub.salesPersonName || 'Sales Executive';
            const isExpanded = !!expandedLeadIds[item.leadId];
            const isCompilingThis = compilingLeadId === item.leadId;

            const grossPrem = formData.totalPremium || formData.rsFromCustomer || formData.finalGrossPremium || formData.rate || '0';
            const netPrem = formData.netPremium || '0';

            return (
              <View style={styles.modernCard}>
                {/* 1. Header Row */}
                <View style={styles.cardTopRow}>
                  <View style={styles.vehIconBox}>
                    <Ionicons name="car-sport" size={20} color={Colors.primary} />
                  </View>
                  <View style={{ flex: 1, paddingLeft: 8 }}>
                    <Text style={styles.cardClientName} numberOfLines={1}>{item.clientName}</Text>
                    <View style={styles.regPill}>
                      <Text style={styles.regPillText}>{item.vehicleNo}</Text>
                    </View>
                  </View>
                  <View style={[styles.badgePill, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[styles.badgePillText, { color: badge.text }]}>{badge.label}</Text>
                  </View>
                </View>

                {item.policyCheck && (checkOnly || hasIssuedPdf) && (
                  <Text style={[styles.checkLabel, item.policyCheck.result === 'CHECKED' ? { color: '#047857' } : item.policyCheck.result === 'PROBLEM' ? { color: '#E11D48' } : { color: '#B45309' }]}>
                    {item.policyCheck.result === 'CHECKED' ? 'Policy check: Checked'
                      : item.policyCheck.result === 'PROBLEM' ? `Policy check: Problem found (${item.policyCheck.problems})` : 'Policy check: Check pending'}
                    {checkOnly && !hasIssuedPdf ? ' · Policy PDF not uploaded' : ''}
                  </Text>
                )}

                {/* 2. Submitter Info */}
                <View style={styles.submitterBar}>
                  <View style={styles.subLeft}>
                    <Ionicons name="person-circle-outline" size={14} color="#64748B" />
                    <Text style={styles.subText}>Sales: <Text style={styles.subBold}>{salesName}</Text></Text>
                  </View>
                  {sub.submittedAt && (
                    <Text style={styles.dateText}>{formatToDateMonthYear(sub.submittedAt)}</Text>
                  )}
                </View>

                {/* 3. Clean Stats Summary Tiles */}
                <View style={styles.statsRow}>
                  <View style={styles.statTile}>
                    <Text style={styles.statTileLabel}>GROSS PREMIUM</Text>
                    <Text style={[styles.statTileVal, { color: '#059669' }]}>₹{grossPrem}</Text>
                  </View>
                  <View style={styles.statTile}>
                    <Text style={styles.statTileLabel}>NET PREMIUM</Text>
                    <Text style={styles.statTileVal}>₹{netPrem}</Text>
                  </View>
                  <View style={styles.statTile}>
                    <Text style={styles.statTileLabel}>DOCUMENTS</Text>
                    <Text style={styles.statTileVal}>{docs.length}</Text>
                  </View>
                </View>

                {/* Reverted Feedback Banner */}
                {st === 'Reverted' && sub.revertReason && (
                  <View style={styles.revertBox}>
                    <Ionicons name="alert-circle" size={15} color="#E11D48" />
                    <Text style={styles.revertBoxText}>Reason: {sub.revertReason}</Text>
                  </View>
                )}

                {/* 4. Company PDF (for the insurer) + Full PDF (internal) */}
                <View style={styles.pdfStrip}>
                  {hasPdf ? (
                    <View style={{ flex: 1, gap: 8 }}>
                      {[
                        { label: 'Company PDF', url: sub.companyPdfUrl, prefix: 'Company_PDF' },
                        { label: 'Full PDF (internal)', url: sub.compiledPdfUrl, prefix: 'Full_PDF' },
                      ].filter((r) => !!r.url).map((r) => (
                        <View key={r.prefix} style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable
                            style={styles.primaryPdfBtn}
                            onPress={() => previewPdf(r.url)}
                            accessibilityLabel={`Open ${r.label}`}
                          >
                            <Ionicons name="eye" size={15} color="#FFFFFF" />
                            <Text style={styles.primaryPdfBtnText}>{r.label}</Text>
                          </Pressable>
                          <Pressable
                            style={styles.secondaryPdfBtn}
                            onPress={() => downloadPdf(r.url, item.vehicleNo, r.prefix)}
                            accessibilityLabel={`Save ${r.label}`}
                          >
                            <Ionicons name="download-outline" size={15} color="#0F172A" />
                            <Text style={styles.secondaryPdfBtnText}>Save</Text>
                          </Pressable>
                        </View>
                      ))}
                      {!sub.companyPdfUrl && (docs.some((d: any) => COMPANY_CATEGORIES.includes(d.category)) ? (
                        // Forms made before there were two PDFs
                        <Pressable
                          style={[styles.compileBtn, { flex: 0 }]}
                          onPress={() => handleCompileOnDemand(item)}
                          disabled={isCompilingThis}
                        >
                          {isCompilingThis ? (
                            <ActivityIndicator size="small" color={Colors.primary} />
                          ) : (
                            <Text style={styles.compileBtnText}>Create Company PDF</Text>
                          )}
                        </Pressable>
                      ) : (
                        <Text style={{ fontSize: 11, color: '#64748B' }}>No Company PDF: none of the company documents are uploaded.</Text>
                      ))}
                    </View>
                  ) : checkOnly && !canReview(item) ? null : docs.length > 0 ? (
                    <Pressable
                      style={styles.compileBtn}
                      onPress={() => handleCompileOnDemand(item)}
                      disabled={isCompilingThis}
                    >
                      {isCompilingThis ? (
                        <ActivityIndicator size="small" color={Colors.primary} />
                      ) : (
                        <>
                          <Ionicons name="sparkles" size={15} color={Colors.primary} />
                          <Text style={styles.compileBtnText}>Create Company PDF + Full PDF</Text>
                        </>
                      )}
                    </Pressable>
                  ) : canReview(item) ? (
                    <View style={{ flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 11, color: '#94A3B8', fontStyle: 'italic' }}>
                        No documents uploaded by Salesperson yet
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      style={styles.uploadPromptBtn}
                      onPress={() => setSelectedLeadModal(item)}
                    >
                      <Ionicons name="cloud-upload-outline" size={15} color={Colors.primary} />
                      <Text style={styles.uploadPromptBtnText}>Upload Documents & Fill Form</Text>
                    </Pressable>
                  )}
                </View>

                {/* 5. Issued Policy Copy Button (If Available) */}
                {hasIssuedPdf && (
                  <Pressable
                    style={styles.issuedPolicyDocBtn}
                    onPress={() => previewPdf(sub.issuedPolicyPdfUrl)}
                  >
                    <Ionicons name="checkmark-done-circle" size={16} color="#059669" />
                    <Text style={styles.issuedPolicyDocText}>View Insurer Issued Policy PDF</Text>
                  </Pressable>
                )}

                {/* 6. Expand / Collapse Full Details Toggle */}
                <Pressable onPress={() => toggleExpand(item.leadId)} style={styles.expandToggleBtn}>
                  <Text style={styles.expandToggleText}>
                    {isExpanded ? 'Hide Details' : `View Filled Form & Documents (${docs.length})`}
                  </Text>
                  <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={14} color="#64748B" />
                </Pressable>

                {/* 7. Expanded Full Particulars & Document Grid */}
                {isExpanded && (
                  <View style={styles.expandedDrawer}>
                    {policyFormSections(item).map((sec, i) => (
                      <View key={sec.title} style={i ? { marginTop: 12 } : undefined}>
                        <Text style={styles.drawerHeading}>{sec.title}</Text>
                        <View style={styles.drawerGrid}>
                          {sec.rows.map((field) => (
                            <Pressable
                              key={field.label}
                              style={styles.drawerGridCol}
                              onPress={() => copyToClipboard(field.value, field.label)}
                            >
                              <Text style={styles.drawerLbl}>{field.label.toUpperCase()}</Text>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
                                <Text selectable style={[styles.drawerVal, { marginTop: 0, flex: 1 }]}>{field.value}</Text>
                                {field.value !== 'N/A' && (
                                  <Ionicons name="copy-outline" size={10} color="#94A3B8" style={{ marginRight: 8 }} />
                                )}
                              </View>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ))}

                    <Text style={[styles.drawerHeading, { marginTop: 12 }]}>Uploaded Documents ({docs.length})</Text>
                    {docs.length === 0 ? (
                      <Text style={styles.noDocsNotice}>No documents attached to this submission yet.</Text>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.docThumbScroll}>
                        {docs.map((doc: any, idx: number) => {
                          const fullDocUrl = resolveMediaUrl(doc.filePath);
                          const isDocPdf = doc.filePath?.toLowerCase().endsWith('.pdf') || doc.fileType === 'application/pdf';
                          return (
                            <Pressable
                              key={idx}
                              style={styles.docThumbBox}
                              onPress={() => previewPdf(fullDocUrl)}
                            >
                              {isDocPdf ? (
                                <View style={styles.docPdfPlaceholder}>
                                  <Ionicons name="document-text" size={24} color={Colors.primary} />
                                  <Text style={styles.docPdfPlaceholderText}>PDF</Text>
                                </View>
                              ) : (
                                <Image source={{ uri: fullDocUrl }} style={styles.docImg} resizeMode="cover" />
                              )}
                              <Text style={styles.docThumbName} numberOfLines={2}>
                                {doc.categoryLabel || DOCUMENT_CATEGORIES[doc.category] || doc.category}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                )}

                {/* 8. Manager Action Toolbar */}
                {(canReview(item) || (checkOnly && canCheck(item))) && (
                  <View style={styles.actionToolbar}>
                    {st === 'Pending_Review' && canReview(item) && (
                      <>
                        <Pressable
                          style={[styles.toolBtn, styles.approveToolBtn]}
                          onPress={() => setApproveItem(item)}
                        >
                          <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
                          <Text style={styles.approveToolBtnText}>Approve</Text>
                        </Pressable>

                        <Pressable
                          style={[styles.toolBtn, styles.revertToolBtn]}
                          onPress={() => {
                            setRevertItem(item);
                            setRevertReason('');
                          }}
                        >
                          <Ionicons name="close-circle-outline" size={15} color="#E11D48" />
                          <Text style={styles.revertToolBtnText}>Revert</Text>
                        </Pressable>
                      </>
                    )}

                    {canIssue && (st === 'Approved' || st === 'Documents_Approved') && (
                      <Pressable
                        style={[styles.toolBtn, styles.issueToolBtn]}
                        onPress={() => {
                          setIssueItem(item);
                          setPolicyNo(sub.issuedPolicyNumber || sub.policyNumber || '');
                          setProvider(formData.insCompany || formData.provider || 'Go Digit');
                          setPremium(formData.rsFromCustomer || formData.finalGrossPremium || formData.totalPremium || '');
                          setPaidAmount(formData.paidAmount || formData.rsFromCustomer || '');
                          setPickedPolicyFile(null);
                        }}
                      >
                        <Ionicons name="cloud-upload" size={15} color="#FFFFFF" />
                        <Text style={styles.issueToolBtnText}>Issue Policy</Text>
                      </Pressable>
                    )}

                    {(checkOnly || (st === 'Policy_Issued' && hasIssuedPdf)) && (
                      <Pressable style={[styles.toolBtn, styles.issueToolBtn]} onPress={() => setCheckLeadId(item.leadId)}>
                        <Ionicons name="checkbox-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.issueToolBtnText}>Policy Check</Text>
                      </Pressable>
                    )}

                    {canIssue && (st === 'Issued' || st === 'Policy_Issued') && !hasIssuedPdf && (
                      <Pressable
                        style={[styles.toolBtn, styles.issueToolBtn]}
                        onPress={() => handleAttachPolicyPdf(item)}
                        disabled={attachingLeadId === item.leadId}
                      >
                        {attachingLeadId === item.leadId ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <Ionicons name="cloud-upload" size={15} color="#FFFFFF" />
                            <Text style={styles.issueToolBtnText}>Upload Policy PDF</Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            );
          }}
        />
      )}

      <PolicyCheckSheet
        leadId={checkLeadId}
        onOpenPaper={previewPdf}
        onClose={(saved) => {
          if (saved && (checkLeadId === 'new' || checkLeadId?.startsWith('outside:'))) setShowOutside(true);
          setCheckLeadId(null);
          if (saved) loadSubmissions();
        }}
      />

      {/* APPROVE MODAL */}
      <Modal visible={!!approveItem} transparent animationType="fade" onRequestClose={() => !approving && setApproveItem(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Ionicons name="checkmark-circle" size={22} color="#059669" />
              <Text style={styles.modalHeaderTitle}>Approve this policy form?</Text>
            </View>
            <Text style={styles.modalHelpText}>
              {approveItem?.clientName} ({approveItem?.vehicleNo}). The staff member will be informed.
            </Text>
            <View style={styles.modalBtnRow}>
              <Pressable style={styles.modalCancelButton} onPress={() => setApproveItem(null)} disabled={approving}>
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalRevertButton, { backgroundColor: '#059669' }]} onPress={handleApprove} disabled={approving}>
                {approving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.modalRevertButtonText}>Approve</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* REVERT MODAL */}
      <Modal visible={!!revertItem} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Ionicons name="alert-circle" size={22} color="#E11D48" />
              <Text style={styles.modalHeaderTitle}>Revert Submission</Text>
            </View>
            <Text style={styles.modalHelpText}>
              Explain why {revertItem?.clientName} ({revertItem?.vehicleNo}) is being returned:
            </Text>

            <TextInput
              style={styles.revertBoxInput}
              placeholder="e.g. Please re-upload clearer RC Book photo..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={4}
              value={revertReason}
              onChangeText={setRevertReason}
            />

            <View style={styles.modalBtnRow}>
              <Pressable
                style={styles.modalCancelButton}
                onPress={() => setRevertItem(null)}
                disabled={reverting}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalRevertButton}
                onPress={handleConfirmRevert}
                disabled={reverting}
              >
                {reverting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalRevertButtonText}>Confirm Revert</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ISSUE POLICY MODAL */}
      <Modal visible={!!issueItem} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.modalHeaderRow}>
                <Ionicons name="ribbon" size={22} color="#059669" />
                <Text style={styles.modalHeaderTitle}>Issue & Upload Policy</Text>
              </View>
              <Text style={styles.modalHelpText}>
                Finalize policy details for {issueItem?.clientName} ({issueItem?.vehicleNo}):
              </Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Policy Number *</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. POL-2026-98124"
                  placeholderTextColor="#94A3B8"
                  value={policyNo}
                  onChangeText={setPolicyNo}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Insurance Provider / Company *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  {['DIGIT', 'CHOLA', 'SHRIRAM', 'SBI', 'TATA AIG', 'RELIANCE', 'ICICI LOMBARD', 'ZUNO', 'IFFCO TOKIO', 'MAGMA', 'ROYAL SUNDARAM', 'HDFC ERGO', 'OTHER'].map(co => (
                    <Pressable
                      key={co}
                      style={[
                        styles.chipSmall,
                        provider === co && styles.chipSmallActive
                      ]}
                      onPress={() => setProvider(co)}
                    >
                      <Text style={[styles.chipSmallText, provider === co && styles.chipSmallTextActive]}>{co}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <TextInput
                  style={styles.formInput}
                  placeholder="Or type custom company..."
                  placeholderTextColor="#94A3B8"
                  value={provider}
                  onChangeText={setProvider}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Policy Type</Text>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {['FULL', 'TP', 'SAOD', 'COMPREHENSIVE', 'NIL DEP'].map(pt => (
                    <Pressable
                      key={pt}
                      style={[
                        styles.chipSmall,
                        policyType === pt && styles.chipSmallActive
                      ]}
                      onPress={() => setPolicyType(pt)}
                    >
                      <Text style={[styles.chipSmallText, policyType === pt && styles.chipSmallTextActive]}>{pt}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Total Premium (₹)</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. 18500"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  value={premium}
                  onChangeText={setPremium}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Paid Amount (₹)</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="Amount collected from customer"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  value={paidAmount}
                  onChangeText={setPaidAmount}
                />
              </View>

              {/* Sales Person Access Switch */}
              <View style={styles.visibilityToggleRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.visibilityToggleTitle}>Allow Sales Person Access</Text>
                  <Text style={styles.visibilityToggleDesc}>
                    {visibleToSales ? 'Sales person can see this policy & docs' : 'Policy will be hidden from sales person'}
                  </Text>
                </View>
                <Switch
                  value={visibleToSales}
                  onValueChange={setVisibleToSales}
                  trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {/* Attach Company Policy PDF */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Attach Insurer Policy PDF / Photo</Text>
                <Pressable
                  style={styles.filePickerButton}
                  onPress={handlePickPolicyDocument}
                >
                  <Ionicons name="cloud-upload-outline" size={18} color={Colors.primary} />
                  <Text style={styles.filePickerButtonText}>
                    {pickedPolicyFile ? pickedPolicyFile.name : 'Choose File from Device'}
                  </Text>
                </Pressable>
                {pickedPolicyFile && (
                  <Text style={styles.filePickedNotice}>✓ File selected: {pickedPolicyFile.name}</Text>
                )}
              </View>

              <View style={styles.modalBtnRow}>
                <Pressable
                  style={styles.modalCancelButton}
                  onPress={() => setIssueItem(null)}
                  disabled={issuing}
                >
                  <Text style={styles.modalCancelButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={styles.modalIssueButton}
                  onPress={handleConfirmIssueAndUploadPolicy}
                  disabled={issuing}
                >
                  {issuing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalIssueButtonText}>Issue Policy ✓</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* LEAD POLICY SUBMISSION MODAL */}
      {selectedLeadModal && (
        <LeadPolicySubmissionModal
          visible={!!selectedLeadModal}
          leadId={selectedLeadModal.leadId}
          lead={selectedLeadModal}
          onClose={() => setSelectedLeadModal(null)}
          onUpdated={() => {
            loadSubmissions();
            setSelectedLeadModal(null);
          }}
        />
      )}

      {/* Zero-height row above the footer, so the button floats over the list at any footer height */}
      {checkOnly && (
        <View>
          <Pressable style={styles.checkFab} onPress={() => setCheckLeadId('new')} accessibilityRole="button" accessibilityLabel="Check a policy that was not filled in the app">
            <Ionicons name="add" size={22} color="#FFFFFF" />
            <Text style={styles.checkFabText}>Policy Check Form</Text>
          </Pressable>
        </View>
      )}

      {/* Sticky Footer */}
      <AppFooter active={checkOnly ? 'policy-check' : 'policy-approvals'} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },

  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  iconBtn: { padding: 6, borderRadius: 8 },
  headerTitle: { fontSize: FontSize.lg, fontWeight: '800', color: '#0F172A' },
  headerSubtitle: { fontSize: 11, color: '#64748B', marginTop: 1 },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    marginHorizontal: Spacing.md,
    marginTop: 10,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A' },

  filterContainer: { marginTop: 10, marginBottom: 4 },
  outsideTabs: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 4, paddingHorizontal: Spacing.md },
  outsideText: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  checkFab: {
    position: 'absolute', right: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 52, paddingHorizontal: 18,
    borderRadius: 26, backgroundColor: Colors.primary, elevation: 8, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8,
  },
  checkFabText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  filterScroll: { paddingHorizontal: Spacing.md, gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '800' },

  centerView: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, fontSize: 13, color: '#64748B' },

  listContent: { padding: Spacing.md, paddingBottom: 110, gap: 12 },

  emptyView: { alignItems: 'center', marginTop: 50, paddingHorizontal: 30 },
  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  emptySubtitle: { fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4 },

  modernCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2
  },

  cardTopRow: { flexDirection: 'row', alignItems: 'center' },
  vehIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.primary + '15',
    justifyContent: 'center',
    alignItems: 'center'
  },
  cardClientName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  regPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    marginTop: 2
  },
  regPillText: { fontSize: 11, fontWeight: '700', color: Colors.primary },

  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1
  },
  checkLabel: { fontSize: 12, fontWeight: '800', marginTop: 8 },
  badgePillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },

  submitterBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9'
  },
  subLeft: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  subText: { fontSize: 11, color: '#64748B' },
  subBold: { fontWeight: '700', color: '#0F172A' },
  dateText: { fontSize: 11, color: '#94A3B8' },

  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  statTile: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9'
  },
  statTileLabel: { fontSize: 9, fontWeight: '700', color: '#94A3B8' },
  statTileVal: { fontSize: 13, fontWeight: '800', color: '#0F172A', marginTop: 2 },

  revertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 6,
    padding: 8,
    marginTop: 10
  },
  revertBoxText: { fontSize: 11, fontWeight: '600', color: '#E11D48', flex: 1 },

  pdfStrip: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  primaryPdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingVertical: 9,
    borderRadius: 8
  },
  primaryPdfBtnText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  secondaryPdfBtn: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  secondaryPdfBtnText: { fontSize: 12, fontWeight: '700', color: '#0F172A' },

  compileBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary + '15',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.primary + '30'
  },
  compileBtnText: { fontSize: 12, fontWeight: '800', color: Colors.primary },

  uploadPromptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  uploadPromptBtnText: { fontSize: 12, fontWeight: '700', color: Colors.primary },

  issuedPolicyDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    paddingVertical: 8,
    marginTop: 8
  },
  issuedPolicyDocText: { fontSize: 11, fontWeight: '800', color: '#059669' },

  expandToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 8,
    paddingVertical: 4
  },
  expandToggleText: { fontSize: 11, fontWeight: '700', color: '#64748B' },

  expandedDrawer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  drawerHeading: { fontSize: 11, fontWeight: '800', color: '#0F172A', textTransform: 'uppercase', marginBottom: 6 },
  drawerGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  drawerGridCol: { width: '50%', paddingVertical: 3 },
  drawerLbl: { fontSize: 9, fontWeight: '700', color: '#94A3B8' },
  drawerVal: { fontSize: 11, fontWeight: '700', color: '#0F172A', marginTop: 1 },

  noDocsNotice: { fontSize: 11, color: '#94A3B8', fontStyle: 'italic', marginVertical: 4 },
  docThumbScroll: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  docThumbBox: {
    width: 80,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 5,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  docImg: { width: 68, height: 68, borderRadius: 6 },
  docPdfPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 6,
    backgroundColor: Colors.primary + '15',
    justifyContent: 'center',
    alignItems: 'center'
  },
  docPdfPlaceholderText: { fontSize: 10, fontWeight: '800', color: Colors.primary, marginTop: 2 },
  docThumbName: { fontSize: 9, fontWeight: '600', color: '#0F172A', textAlign: 'center', marginTop: 3 },

  actionToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9'
  },
  toolBtn: {
    flexGrow: 1,
    flexBasis: '30%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 40
  },
  approveToolBtn: { backgroundColor: '#059669' },
  approveToolBtnText: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  revertToolBtn: { backgroundColor: '#FFF1F2', borderWidth: 1, borderColor: '#FECDD3' },
  revertToolBtnText: { fontSize: 11, fontWeight: '800', color: '#E11D48' },
  issueToolBtn: { backgroundColor: '#2563EB' },
  issueToolBtnText: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  editFormBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.primary + '15',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  editFormBtnText: { fontSize: 11, fontWeight: '700', color: Colors.primary },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg
  },
  modalCard: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 5
  },
  modalHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  modalHeaderTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  modalHelpText: { fontSize: 12, color: '#64748B', marginBottom: 12 },

  revertBoxInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: '#0F172A',
    textAlignVertical: 'top',
    height: 85
  },

  formGroup: { marginBottom: 10 },
  formLabel: { fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 4 },
  formInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    color: '#0F172A'
  },
  filePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: Colors.primary + '40',
    borderStyle: 'dashed',
    borderRadius: 8,
    padding: 12,
    justifyContent: 'center'
  },
  filePickerButtonText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  filePickedNotice: { fontSize: 11, fontWeight: '700', color: '#059669', marginTop: 4 },

  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14
  },
  modalCancelButton: { paddingVertical: 8, paddingHorizontal: 14 },
  modalCancelButtonText: { fontSize: 13, fontWeight: '700', color: '#64748B' },
  modalRevertButton: {
    backgroundColor: '#E11D48',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8
  },
  modalRevertButtonText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  modalIssueButton: {
    backgroundColor: '#059669',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8
  },
  modalIssueButtonText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },

  chipSmall: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginRight: 6,
    marginBottom: 4,
  },
  chipSmallActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipSmallText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  chipSmallTextActive: {
    color: '#FFFFFF',
  },
  visibilityToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DCFCE7',
    marginBottom: 10,
  },
  visibilityToggleTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
  visibilityToggleDesc: {
    fontSize: 10,
    color: '#047857',
    marginTop: 1,
  },
});
