import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  StatusBar,
  Modal,
  Linking,
  Alert,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { leadsService } from '../../src/services/leads';
import { useCacheStore } from '../../src/store/cacheStore';
import AppFooter from '../../src/components/AppFooter';
import Sidebar from '../../src/components/Sidebar';
import LeadPolicySubmissionModal from '../../src/components/LeadPolicySubmissionModal';
import HomePunchCard from '../../src/components/hr/HomePunchCard';
import HomeBanners from '../../src/components/home/HomeBanners';
import WorkspaceSection from '../../src/components/home/WorkspaceSection';
import ScoreboardSection from '../../src/components/home/ScoreboardSection';
import HisabSummaryCard from '../../src/components/home/HisabSummaryCard';
import { SheetPressable, SheetView } from '../../src/components/SheetView';

export default function DashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { cache, setCache, loadCache } = useCacheStore();

  const roleUpper = user?.role?.toUpperCase() || '';
  const isSuperAdminEmail = user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com';
  const isAdmin = roleUpper === 'SUPER ADMIN' || roleUpper === 'ADMIN' || roleUpper.includes('ADMIN') || isSuperAdminEmail;
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'));
  const isAccountant = roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE');
  const isHrManager = roleUpper === 'HR MANAGER' || roleUpper === 'HR' || roleUpper.includes('HR');
  const isSales = !isAdmin && !isManager && !isAccountant && !isHrManager;

  const roleTheme = isAdmin
    ? { bg: '#FEF2F2', border: '#FECACA', text: '#DC2626', label: 'SUPER ADMIN' }
    : isManager
    ? { bg: '#EFF6FF', border: '#BFDBFE', text: '#2563EB', label: 'MANAGER' }
    : isAccountant
    ? { bg: '#FFFBEB', border: '#FDE68A', text: '#D97706', label: 'ACCOUNTANT' }
    : isHrManager
    ? { bg: '#FAF5FF', border: '#E9D5FF', text: '#7E22CE', label: 'HR MANAGER' }
    : { bg: '#ECFDF5', border: '#A7F3D0', text: '#059669', label: user?.role?.toUpperCase() || 'SALES EXECUTIVE' };

  const userName = user?.full_name || user?.name || (isSuperAdminEmail ? 'Admin' : 'Torque Advisor');
  const userInitials = userName
    .split(' ')
    .map((p: string) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'TA';

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const [items, setItems] = useState<any[]>(
    cache['/dashboard/stats']?.items || []
  );
  const [refreshing, setRefreshing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Modals
  const [fabActionVisible, setFabActionVisible] = useState(false);

  // Floating Actions: 1. APPLY (Action Sheet + Leave Application Modal)
  const [applyMenuVisible, setApplyMenuVisible] = useState(false);
  const [leaveModalVisible, setLeaveModalVisible] = useState(false);
  const [leaveType, setLeaveType] = useState<'casual' | 'sick' | 'paid'>('casual');
  const [leaveStartDate, setLeaveStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveEndDate, setLeaveEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // Floating Actions: 2. Direct Make Policy / Policy To Be Done Modal State
  const [makePolicySearchVisible, setMakePolicySearchVisible] = useState(false);
  const [makePolicyVehicle, setMakePolicyVehicle] = useState('');
  const [makePolicyClientName, setMakePolicyClientName] = useState('');
  const [makePolicyPhone, setMakePolicyPhone] = useState('');
  const [makePolicySearching, setMakePolicySearching] = useState(false);
  const [recentLeads, setRecentLeads] = useState<any[]>([]);
  const [selectedPolicyLead, setSelectedPolicyLead] = useState<any>(null);
  const [makePolicyModalVisible, setMakePolicyModalVisible] = useState(false);

  // Floating Actions: 3. Plus (+) Quick Add Menu State
  const [plusMenuVisible, setPlusMenuVisible] = useState(false);

  const loadRecentLeads = useCallback(async () => {
    try {
      const cached = cache['/leads'];
      if (cached && Array.isArray(cached) && cached.length > 0) {
        setRecentLeads(cached.slice(0, 6));
        return;
      }
      const res = await api.get<any>('/leads?limit=6&sortBy=createdAt&sortOrder=desc');
      const leads = res?.data || res?.leads || res || [];
      if (Array.isArray(leads) && leads.length > 0) {
        setRecentLeads(leads);
      }
    } catch (err) {
      console.warn('Failed to load recent leads for policy form:', err);
    }
  }, [cache]);

  const handleOpenPolicyForLead = (lead: any) => {
    setSelectedPolicyLead(lead);
    setMakePolicySearchVisible(false);
    setMakePolicyModalVisible(true);
  };

  const handleProceedMakePolicy = async () => {
    const rawV = makePolicyVehicle.trim().toUpperCase();
    const rawName = makePolicyClientName.trim();
    const rawPhone = makePolicyPhone.replace(/\D/g, '');
    if (!rawV) {
      Alert.alert('Vehicle Required', 'Please enter a vehicle registration number (e.g. GJ01AB1234).');
      return;
    }
    if (!rawName) {
      Alert.alert('Customer Name Required', 'Please enter the Client / Customer Name.');
      return;
    }
    if (rawPhone.length !== 10) {
      Alert.alert('Phone Required', 'Please enter a valid 10-digit Customer Phone Number.');
      return;
    }
    const cleanReg = rawV.replace(/[^A-Za-z0-9]/g, '');
    setMakePolicySearching(true);
    try {
      let found = recentLeads.find((l) => {
        const v = (l.vehicleNo || l.vehicle_no || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        return v === cleanReg;
      });

      if (!found) {
        const localMatches = await leadsService.listLocal({ search: cleanReg, limit: 1 });
        if (localMatches && localMatches.length > 0) {
          found = {
            id: localMatches[0].id,
            vehicleNo: localMatches[0].vehicle_no,
            clientName: localMatches[0].client_name,
            clientPhone: localMatches[0].client_phone,
            expiryDate: localMatches[0].expiry_date,
            status: localMatches[0].status,
          };
        }
      }

      if (!found) {
        const searchRes = await api.get<any>(`/leads?search=${encodeURIComponent(cleanReg)}&limit=1`).catch(() => null);
        const data = searchRes?.data || searchRes?.leads || searchRes || [];
        if (Array.isArray(data) && data.length > 0) {
          found = data[0];
        }
      }

      if (found) {
        handleOpenPolicyForLead(found);
        return;
      }

      const cName = makePolicyClientName.trim() || 'New Customer';
      const cPhone = makePolicyPhone.trim();
      let createdLead: any = null;

      try {
        const createRes = await api.post<any>('/leads', {
          vehicleNo: cleanReg,
          clientName: cName,
          clientPhone: cPhone || undefined,
          status: 'interested',
        });
        createdLead = createRes?.data || createRes?.lead || createRes;
      } catch (postErr) {
        console.warn('Backend lead creation failed, generating local lead record:', postErr);
      }

      if (createdLead && createdLead.id) {
        handleOpenPolicyForLead(createdLead);
      } else {
        handleOpenPolicyForLead({
          id: `temp-${Date.now()}`,
          vehicleNo: cleanReg,
          clientName: cName,
          clientPhone: cPhone,
          status: 'interested',
        });
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not open policy form');
    } finally {
      setMakePolicySearching(false);
    }
  };

  const handleSubmitLeave = async () => {
    if (!leaveStartDate.trim() || !leaveEndDate.trim()) {
      Alert.alert('Dates Required', 'Please enter start and end dates (YYYY-MM-DD).');
      return;
    }
    if (!leaveReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a reason for your leave.');
      return;
    }
    const leaveStart = new Date(leaveStartDate.trim());
    const leaveEnd = new Date(leaveEndDate.trim());
    if (isNaN(leaveStart.getTime()) || isNaN(leaveEnd.getTime())) {
      Alert.alert('Invalid date', 'Please pick valid start and end dates.');
      return;
    }
    if (leaveEnd < leaveStart) {
      Alert.alert('Invalid date', 'End date cannot be before start date.');
      return;
    }
    setLeaveSubmitting(true);
    try {
      await api.post('/hr/leaves', {
        userId: user?.id,
        startDate: leaveStart.toISOString(),
        endDate: leaveEnd.toISOString(),
        reason: leaveReason.trim(),
        type: leaveType.charAt(0).toUpperCase() + leaveType.slice(1),
        status: 'Pending',
      });
      setLeaveModalVisible(false);
      setLeaveReason('');
      Alert.alert('Leave Submitted', 'Your leave application has been submitted for approval.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to submit leave application');
    } finally {
      setLeaveSubmitting(false);
    }
  };

  // Hydrate cache on mount
  useEffect(() => {
    loadCache().then(() => {
      const cached = cache['/dashboard/stats'];
      if (cached) {
        if (cached.items) setItems(cached.items);
      }
    });
  }, []);

  // Home sections (banners, workspace, scoreboard) reload when this key changes.
  const [homeRefreshKey, setHomeRefreshKey] = useState(0);
  // The punch card reloads itself on focus; remount it only on pull-to-refresh.
  const [punchKey, setPunchKey] = useState(0);
  const firstFocus = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const nRes: any = await api.get('/notifications?limit=6').catch(() => null);
      const nData = nRes?.data || nRes;
      const newItems = nData?.notifications || nData || [];
      const list = Array.isArray(newItems) ? newItems : [];
      setItems(list);
      setCache('/dashboard/stats', { items: list, timestamp: Date.now() });
    } catch (e) {
      console.warn('Dashboard load error:', e);
    }
  }, [setCache]);

  useFocusEffect(
    useCallback(() => {
      loadData();
      if (firstFocus.current) {
        firstFocus.current = false;
      } else {
        setHomeRefreshKey((k) => k + 1);
      }
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    setCache('/dashboard/stats', null);
    setHomeRefreshKey((k) => k + 1);
    setPunchKey((k) => k + 1);
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Drawer Sidebar */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* 1. TOP HEADER (Modern, Sleek, Role-Badge Driven) */}
      <View style={styles.header}>
        {/* Left: User Profile Avatar with Initials & Online Dot */}
        <Pressable onPress={() => setSidebarOpen(true)} style={styles.avatarButton}>
          <View style={[styles.avatarCircle, { backgroundColor: roleTheme.bg, borderColor: roleTheme.border }]}>
            <Text style={[styles.avatarInitials, { color: roleTheme.text }]}>{userInitials}</Text>
          </View>
          <View style={styles.onlineDot} />
        </Pressable>

        {/* Center: Greeting, Name & Dynamic Role Chip */}
        <View style={styles.headerCenter}>
          <Text style={styles.headerGreeting}>{getGreeting()}</Text>
          <Text style={styles.advisorName} numberOfLines={1}>
            {userName}
          </Text>
          <View style={[styles.headerRolePill, { backgroundColor: roleTheme.bg, borderColor: roleTheme.border }]}>
            <Text style={[styles.headerRolePillText, { color: roleTheme.text }]}>
              {roleTheme.label}
            </Text>
          </View>
        </View>

        {/* Right Action Icons: Refresh & Notification */}
        <View style={styles.headerActions}>
          <Pressable onPress={onRefresh} style={styles.headerIconBtn}>
            <Ionicons name="sync-outline" size={18} color="#0F172A" />
          </Pressable>

          <Pressable
            onPress={() => router.push('/(protected)/notifications')}
            style={styles.headerIconBtn}
          >
            <Ionicons name="notifications-outline" size={20} color="#0F172A" />
            {items.length > 0 && (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>
                  {items.length > 9 ? '9+' : items.length}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#002FA7" />}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. BANNERS (admin-editable: announcement, rate update, social post, custom) */}
        <HomeBanners refreshKey={homeRefreshKey} />

        {/* 1b. TODAY'S HISAB (Manager / Admin only) — right below the banners */}
        {(isAdmin || isManager) && <HisabSummaryCard refreshKey={homeRefreshKey} />}

        {/* 2. WORKSPACE (non-admins only) */}
        <WorkspaceSection refreshKey={homeRefreshKey} />

        {/* 3. SCOREBOARD (admins see full team boards + policies) */}
        <ScoreboardSection refreshKey={homeRefreshKey} />

        {/* 4. HR & ATTENDANCE: punch in / punch out + HR shortcuts */}
        <View style={styles.hrSection}>
          <Text style={styles.hrSectionTitle} accessibilityRole="header">{'HR & Attendance'}</Text>
        </View>
        <HomePunchCard key={`punch-${punchKey}`} />


        <View style={{ height: 96 }} />
      </ScrollView>

      {/* 6. 3 FLOATING ACTION BUTTONS (Available on Home for All Roles) */}
      <View style={styles.floatingBtnRow} pointerEvents="box-none">
        {/* Left: APPLY */}
        <Pressable
          style={({ pressed }) => [styles.floatingActionBtn, pressed && styles.floatingBtnPressed]}
          onPress={() => setApplyMenuVisible(true)}
        >
          <Ionicons name="document-text-outline" size={17} color="#FFFFFF" style={{ marginBottom: 2 }} />
          <Text style={styles.floatingBtnApplyText}>APPLY</Text>
        </Pressable>

        {/* Center: Policy To Be Done */}
        <Pressable
          style={({ pressed }) => [styles.floatingActionBtn, pressed && styles.floatingBtnPressed]}
          onPress={() => {
            loadRecentLeads();
            setMakePolicySearchVisible(true);
          }}
        >
          <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" style={{ marginBottom: 1 }} />
          <Text style={styles.floatingBtnPolicyLine1}>Policy</Text>
          <Text style={styles.floatingBtnPolicyLine2}>To Be Done</Text>
        </Pressable>

        {/* Right: + Quick Add */}
        <Pressable
          style={({ pressed }) => [styles.floatingActionBtn, pressed && styles.floatingBtnPressed]}
          onPress={() => setPlusMenuVisible(true)}
        >
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* 7. STICKY BOTTOM FOOTER (Role-Adaptive Footer) */}
      <AppFooter active="home" />

      {/* MODAL: QUICK ACTIONS FAB (Role Adaptive) */}
      <Modal
        visible={fabActionVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFabActionVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setFabActionVisible(false)}
        >
          <SheetView style={styles.fabActionSheet}>
            <Text style={styles.fabSheetTitle}>Quick Actions</Text>

            {isAccountant ? (
              <>
                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/cheques');
                  }}
                >
                  <Ionicons name="card" size={20} color="#D97706" />
                  <Text style={styles.fabSheetItemText}>Inward / Deposit Cheque</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/ughrani');
                  }}
                >
                  <Ionicons name="wallet" size={20} color="#DC2626" />
                  <Text style={styles.fabSheetItemText}>Log Ughrani Collection</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/finance');
                  }}
                >
                  <Ionicons name="cash" size={20} color="#16A34A" />
                  <Text style={styles.fabSheetItemText}>Open Finance Ledger</Text>
                </Pressable>
              </>
            ) : isHrManager ? (
              <>
                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/users');
                  }}
                >
                  <Ionicons name="person-add" size={20} color="#2563EB" />
                  <Text style={styles.fabSheetItemText}>Add Staff Member</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/onboarding-approvals');
                  }}
                >
                  <Ionicons name="checkmark-circle" size={20} color="#7E22CE" />
                  <Text style={styles.fabSheetItemText}>Review Onboardings</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/payroll');
                  }}
                >
                  <Ionicons name="cash" size={20} color="#16A34A" />
                  <Text style={styles.fabSheetItemText}>View Payroll Slips</Text>
                </Pressable>
              </>
            ) : isSales ? (
              <>
                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/lead/new');
                  }}
                >
                  <Ionicons name="person-add" size={20} color="#002FA7" />
                  <Text style={styles.fabSheetItemText}>New Lead Entry</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/follow-ups');
                  }}
                >
                  <Ionicons name="calendar" size={20} color="#6366F1" />
                  <Text style={styles.fabSheetItemText}>Schedule Customer Follow-up</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/rate-calculator');
                  }}
                >
                  <Ionicons name="calculator" size={20} color="#059669" />
                  <Text style={styles.fabSheetItemText}>Rate Calculator & Quotes</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/claims');
                  }}
                >
                  <Ionicons name="document-text" size={20} color="#DC2626" />
                  <Text style={styles.fabSheetItemText}>File Claim Intimation</Text>
                </Pressable>
              </>
            ) : (
              // Admin & Manager
              <>
                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/lead/new');
                  }}
                >
                  <Ionicons name="person-add" size={20} color="#002FA7" />
                  <Text style={styles.fabSheetItemText}>New Lead Entry</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/policy-approvals');
                  }}
                >
                  <Ionicons name="shield-checkmark" size={20} color="#DC2626" />
                  <Text style={styles.fabSheetItemText}>Review Policies To Be Done</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/rate-calculator');
                  }}
                >
                  <Ionicons name="calculator" size={20} color="#059669" />
                  <Text style={styles.fabSheetItemText}>Rate Calculator & Quotes</Text>
                </Pressable>

                <Pressable
                  style={styles.fabSheetItem}
                  onPress={() => {
                    setFabActionVisible(false);
                    router.push('/(protected)/cheques');
                  }}
                >
                  <Ionicons name="card" size={20} color="#D97706" />
                  <Text style={styles.fabSheetItemText}>Cheques Clearing Desk</Text>
                </Pressable>
              </>
            )}

            <Pressable
              style={styles.fabSheetItem}
              onPress={() => {
                setFabActionVisible(false);
                Linking.openURL('tel:9510819589').catch(() => {});
              }}
            >
              <Ionicons name="call" size={20} color="#2563EB" />
              <Text style={styles.fabSheetItemText}>Call Support Desk</Text>
            </Pressable>
          </SheetView>
        </Pressable>
      </Modal>

      {/* MODAL: APPLY BUTTON ACTION SHEET */}
      <Modal
        visible={applyMenuVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setApplyMenuVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setApplyMenuVisible(false)}>
          <SheetPressable style={styles.menuSheetCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuSheetHeader}>
              <View style={styles.menuSheetHeaderIconWrap}>
                <Ionicons name="document-text" size={22} color="#002FA7" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.menuSheetTitle}>Apply & Requests</Text>
                <Text style={styles.menuSheetSub}>Submit leave, expense, or quick application</Text>
              </View>
              <Pressable onPress={() => setApplyMenuVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <View style={styles.menuItemsGrid}>
              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setApplyMenuVisible(false);
                  setLeaveModalVisible(true);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="calendar-outline" size={20} color="#002FA7" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Apply for Leave</Text>
                  <Text style={styles.menuItemDesc}>Submit casual, sick, or paid leave request</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setApplyMenuVisible(false);
                  router.push('/(protected)/finance' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#ECFDF5' }]}>
                  <Ionicons name="receipt-outline" size={20} color="#059669" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Expense / Finance Desk</Text>
                  <Text style={styles.menuItemDesc}>Log vouchers, expenses, or reimbursements</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setApplyMenuVisible(false);
                  router.push('/(protected)/rate-calculator' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#FAF5FF' }]}>
                  <Ionicons name="calculator-outline" size={20} color="#7C3AED" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Rate Calculator & Quote</Text>
                  <Text style={styles.menuItemDesc}>Generate instant multi-insurer customer quote</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setApplyMenuVisible(false);
                  setFabActionVisible(true);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#FFFBEB' }]}>
                  <Ionicons name="flash-outline" size={20} color="#D97706" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Role Quick Actions</Text>
                  <Text style={styles.menuItemDesc}>Open shortcuts tailored to your role</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>
            </View>
          </SheetPressable>
        </Pressable>
      </Modal>

      {/* MODAL: LEAVE APPLICATION FORM */}
      <Modal
        visible={leaveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLeaveModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setLeaveModalVisible(false)}>
          <Pressable style={styles.makePolicyCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.makePolicyHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center' }}>
                  <Ionicons name="calendar" size={18} color="#002FA7" />
                </View>
                <View>
                  <Text style={styles.makePolicyTitle}>Apply for Leave</Text>
                  <Text style={styles.makePolicySub}>Sent to HR & Admin for approval</Text>
                </View>
              </View>
              <Pressable onPress={() => setLeaveModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {(['casual', 'sick', 'paid'] as const).map((t) => (
                <Pressable
                  key={t}
                  style={[styles.leaveTypeChip, leaveType === t && styles.leaveTypeChipActive]}
                  onPress={() => setLeaveType(t)}
                >
                  <Text style={[styles.leaveTypeChipText, leaveType === t && styles.leaveTypeChipTextActive]}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.makePolicyInputWrap}>
              <Text style={styles.leaveInputLabel}>Start Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.makePolicyTextInput}
                value={leaveStartDate}
                onChangeText={setLeaveStartDate}
                placeholder="2026-11-25"
                placeholderTextColor="#94A3B8"
              />
            </View>

            <View style={styles.makePolicyInputWrap}>
              <Text style={styles.leaveInputLabel}>End Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.makePolicyTextInput}
                value={leaveEndDate}
                onChangeText={setLeaveEndDate}
                placeholder="2026-11-25"
                placeholderTextColor="#94A3B8"
              />
            </View>

            <View style={styles.makePolicyInputWrap}>
              <Text style={styles.leaveInputLabel}>Reason *</Text>
              <TextInput
                style={[styles.makePolicyTextInput, { minHeight: 72, textAlignVertical: 'top' }]}
                value={leaveReason}
                onChangeText={setLeaveReason}
                placeholder="Enter reason for leave..."
                placeholderTextColor="#94A3B8"
                multiline
              />
            </View>

            <Pressable
              style={[styles.makePolicyProceedBtn, leaveSubmitting && { opacity: 0.6 }]}
              onPress={handleSubmitLeave}
              disabled={leaveSubmitting}
            >
              {leaveSubmitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.makePolicyProceedText}>Submit Leave Request</Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* MODAL: DIRECT MAKE POLICY / POLICY TO BE DONE */}
      <Modal
        visible={makePolicySearchVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMakePolicySearchVisible(false)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setMakePolicySearchVisible(false)}
        >
          <Pressable style={styles.makePolicyCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.makePolicyHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#FEE2E2', justifyContent: 'center', alignItems: 'center' }}>
                  <Ionicons name="shield-checkmark" size={18} color="#DC2626" />
                </View>
                <View>
                  <Text style={styles.makePolicyTitle}>Policy To Be Done</Text>
                  <Text style={styles.makePolicySub}>Direct Make Policy Form & Document Flow</Text>
                </View>
              </View>
              <Pressable onPress={() => setMakePolicySearchVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 420 }}>
              <View style={styles.makePolicyInputWrap}>
                <Text style={styles.leaveInputLabel}>Vehicle Number *</Text>
                <TextInput
                  style={styles.makePolicyTextInput}
                  placeholder="e.g. GJ01AB1234"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="characters"
                  value={makePolicyVehicle}
                  onChangeText={(val) => setMakePolicyVehicle(val.toUpperCase())}
                />
              </View>

              <View style={styles.makePolicyInputWrap}>
                <Text style={styles.leaveInputLabel}>Client / Customer Name *</Text>
                <TextInput
                  style={styles.makePolicyTextInput}
                  placeholder="e.g. Rajesh Kumar"
                  placeholderTextColor="#94A3B8"
                  value={makePolicyClientName}
                  onChangeText={setMakePolicyClientName}
                />
              </View>

              <View style={styles.makePolicyInputWrap}>
                <Text style={styles.leaveInputLabel}>Customer Phone Number *</Text>
                <TextInput
                  style={styles.makePolicyTextInput}
                  placeholder="e.g. 9876543210"
                  placeholderTextColor="#94A3B8"
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={makePolicyPhone}
                  onChangeText={setMakePolicyPhone}
                />
              </View>

              <Pressable
                style={[styles.makePolicyProceedBtn, makePolicySearching && { opacity: 0.6 }]}
                onPress={handleProceedMakePolicy}
                disabled={makePolicySearching}
              >
                {makePolicySearching ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Ionicons name="document-text" size={17} color="#FFFFFF" />
                    <Text style={styles.makePolicyProceedText}>Open Policy Submission Form →</Text>
                  </>
                )}
              </Pressable>

              {recentLeads && recentLeads.length > 0 && (
                <View style={{ marginTop: 12 }}>
                  <Text style={[styles.leaveInputLabel, { marginBottom: 8 }]}>Or Pick from Recent Leads</Text>
                  {recentLeads.slice(0, 5).map((l) => (
                    <Pressable
                      key={l.id || l.vehicleNo}
                      style={styles.recentLeadRow}
                      onPress={() => handleOpenPolicyForLead(l)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recentLeadVeh}>{l.vehicleNo || l.vehicle_no || 'N/A'}</Text>
                        <Text style={styles.recentLeadName}>{l.clientName || l.client_name || 'Customer'}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                    </Pressable>
                  ))}
                </View>
              )}

              <Pressable
                style={styles.deskLinkBtn}
                onPress={() => {
                  setMakePolicySearchVisible(false);
                  router.push('/(protected)/policy-approvals' as any);
                }}
              >
                <Ionicons name="folder-open-outline" size={16} color="#DC2626" />
                <Text style={styles.deskLinkText}>Open Full Policies To Be Done Desk →</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* DIRECT POLICY SUBMISSION MODAL */}
      {selectedPolicyLead && (
        <LeadPolicySubmissionModal
          visible={makePolicyModalVisible}
          leadId={selectedPolicyLead.id}
          lead={selectedPolicyLead}
          onClose={() => {
            setMakePolicyModalVisible(false);
            setSelectedPolicyLead(null);
          }}
          onUpdated={() => {
            loadData();
          }}
        />
      )}

      {/* MODAL: PLUS BUTTON (ADD NEW) ACTION SHEET */}
      <Modal
        visible={plusMenuVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPlusMenuVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setPlusMenuVisible(false)}>
          <SheetPressable style={styles.menuSheetCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuSheetHeader}>
              <View style={styles.menuSheetHeaderIconWrap}>
                <Ionicons name="add-circle" size={24} color="#002FA7" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.menuSheetTitle}>Add New Entry</Text>
                <Text style={styles.menuSheetSub}>Choose an action to log or initiate</Text>
              </View>
              <Pressable onPress={() => setPlusMenuVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <View style={styles.menuItemsGrid}>
              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push('/(protected)/lead/new' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#EEF2FF' }]}>
                  <Ionicons name="person-add" size={20} color="#002FA7" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Add New Lead</Text>
                  <Text style={styles.menuItemDesc}>Create a new motor insurance inquiry</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push('/(protected)/claims' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#FEE2E2' }]}>
                  <Ionicons name="document-text" size={20} color="#DC2626" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Add New Claim</Text>
                  <Text style={styles.menuItemDesc}>File new client claim intimation</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push('/(protected)/cheques' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#ECFDF5' }]}>
                  <Ionicons name="card" size={20} color="#059669" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Payment</Text>
                  <Text style={styles.menuItemDesc}>Inward cheque or credit collection</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push('/(protected)/loan-inquiries' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="cash" size={20} color="#2563EB" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>Loan Inquiry</Text>
                  <Text style={styles.menuItemDesc}>Vehicle loan or refinance lead</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push('/(protected)/rto' as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#FAF5FF' }]}>
                  <Ionicons name="car" size={20} color="#7C3AED" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>RTO Work Inquiry</Text>
                  <Text style={styles.menuItemDesc}>RC Transfer, NOC, Passing, Fitness</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>

              <Pressable
                style={styles.menuActionItem}
                onPress={() => {
                  setPlusMenuVisible(false);
                  router.push({ pathname: '/(protected)/rto', params: { type: 'license' } } as any);
                }}
              >
                <View style={[styles.menuItemIconBg, { backgroundColor: '#FFFBEB' }]}>
                  <Ionicons name="id-card" size={20} color="#D97706" />
                </View>
                <View style={styles.menuItemTextWrap}>
                  <Text style={styles.menuItemTitle}>License Inquiry</Text>
                  <Text style={styles.menuItemDesc}>Driving license & permit services</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
              </Pressable>
            </View>
          </SheetPressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hrSection: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 4 },
  hrSectionTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  container: { flex: 1, backgroundColor: '#F8FAFC' },

  /* 1. Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  avatarButton: { position: 'relative' },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  headerCenter: { flex: 1, marginLeft: 10 },
  headerGreeting: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  advisorName: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 1 },
  headerRolePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    marginTop: 3,
  },
  headerRolePillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  avatarInitials: {
    fontSize: 14,
    fontWeight: '800',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notifBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },

  /* 2. Hero Carousel */

  /* 3. My Performance Section */

  /* 4. Recommended For You / Core SOP Modules */

  /* 5. Vehicle Categories Section */

  /* 6. Recent Activity */

  /* 7. Floating Action Button */

  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  /* SOP Modal */

  /* Rewards Modal */

  /* Brand Modal */

  /* FAB Action Sheet */
  fabActionSheet: {
    width: '100%',
    position: 'absolute',
    bottom: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  fabSheetTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  fabSheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
  },
  fabSheetItemText: { fontSize: 14, fontWeight: '700', color: '#1E293B' },

  /* 3 Floating Action Pill Buttons (All Roles on Home) */
  floatingBtnRow: {
    position: 'absolute',
    bottom: 72,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    zIndex: 99,
  },
  floatingActionBtn: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#002FA7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    shadowColor: '#002FA7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingBtnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  floatingBtnApplyText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  floatingBtnPolicyLine1: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
  floatingBtnPolicyLine2: {
    color: '#E0E7FF',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
  },

  /* Action Sheet Menu Cards (Plus & Apply) */
  menuSheetCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 34,
    position: 'absolute',
    bottom: 0,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 12,
  },
  menuSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  menuSheetHeaderIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuSheetTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  menuSheetSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  menuItemsGrid: { gap: 8 },
  menuActionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  menuItemIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  menuItemTextWrap: { flex: 1 },
  menuItemTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  menuItemDesc: { fontSize: 11, color: '#64748B', marginTop: 2 },

  /* Policy To Be Done & Leave Modals */
  makePolicyCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '85%',
  },
  makePolicyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  makePolicyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  makePolicySub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  makePolicyInputWrap: { marginBottom: 12 },
  leaveInputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 5,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  makePolicyTextInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  makePolicyProceedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#002FA7',
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 4,
  },
  makePolicyProceedText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  recentLeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 6,
  },
  recentLeadVeh: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  recentLeadName: { fontSize: 11, color: '#64748B', marginTop: 1 },
  deskLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deskLinkText: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  leaveTypeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  leaveTypeChipActive: {
    backgroundColor: '#002FA7',
    borderColor: '#002FA7',
  },
  leaveTypeChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  leaveTypeChipTextActive: { color: '#FFFFFF' },
});
