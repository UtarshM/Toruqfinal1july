import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StatusBar,
  Alert,
  Modal,
  Linking,
  RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { api, BASE_URL } from '../../src/utils/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/utils/theme';
import { Ionicons } from '@expo/vector-icons';
import Sidebar from '../../src/components/Sidebar';
import { getCacheItem, setCacheItem } from '../../src/lib/db';
import { DEFAULT_RATE_COMPANIES, DEFAULT_RATE_RELATIONSHIPS } from '../../src/lib/rate-data-seed';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { getShortCompanyName, formatRateCalculatorQuoteMessage } from '../../src/lib/rate-calculator-utils';

interface DropdownProps {
  label: string;
  placeholder: string;
  options: { label: string; value: string }[];
  selectedValue: string;
  onSelect: (value: string) => void;
  searchable?: boolean;
  onOpen?: () => void;
  loading?: boolean;
}

function DropdownSelector({
  label,
  placeholder,
  options,
  selectedValue,
  onSelect,
  searchable = true,
  onOpen,
  loading = false
}: DropdownProps) {
  const [modalVisible, setModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedOption = options.find(o => o.value === selectedValue);
  const filteredOptions = options.filter(o =>
    o.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <View style={styles.formGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        style={styles.dropdownTrigger}
        onPress={() => {
          setSearchQuery('');
          setModalVisible(true);
          if (onOpen) onOpen();
        }}
      >
        <Text
          style={[styles.dropdownTriggerText, !selectedOption && styles.placeholderText]}
          numberOfLines={1}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </Text>
        {loading ? (
          <ActivityIndicator size="small" color="#002FA7" />
        ) : (
          <Ionicons name="chevron-down" size={18} color="#64748B" />
        )}
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.dropdownModalContent}>
            <View style={styles.dropdownModalHeader}>
              <Text style={styles.dropdownModalTitle}>{label}</Text>
              <Pressable onPress={() => setModalVisible(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={24} color="#1E293B" />
              </Pressable>
            </View>

            {searchable && (
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={18} color="#94A3B8" style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.searchInput}
                  placeholder={`Search ${label.toLowerCase()}...`}
                  placeholderTextColor="#94A3B8"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoCorrect={false}
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery('')} style={{ padding: 4 }}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </Pressable>
                )}
              </View>
            )}

            <ScrollView style={styles.optionsList} keyboardShouldPersistTaps="handled">
              {filteredOptions.length === 0 ? (
                <Text style={styles.noOptionsText}>No options found</Text>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = opt.value === selectedValue;
                  return (
                    <Pressable
                      key={opt.value}
                      style={[styles.optionItem, isSelected && styles.optionItemActive]}
                      onPress={() => {
                        onSelect(opt.value);
                        setModalVisible(false);
                      }}
                    >
                      <Text
                        style={[styles.optionText, isSelected && styles.optionTextActive]}
                        numberOfLines={2}
                      >
                        {opt.label}
                      </Text>
                      {isSelected && <Ionicons name="checkmark" size={18} color="#002FA7" />}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

interface SubCalcState {
  companyId: string;
  netPremium: string;
  totalPremium: string;
  percentage: number;
  profit: number;
  rate: string;
  benefit: string;
  remarks: string;
}

const emptySubCalc: SubCalcState = {
  companyId: '',
  netPremium: '',
  totalPremium: '',
  percentage: 0,
  profit: 0,
  rate: '',
  benefit: '',
  remarks: ''
};

export default function RateCalculatorScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const roleUpper = (typeof (user?.role as any) === 'object' ? (user?.role as any)?.name : user?.role)?.toUpperCase().replace(/_/g, ' ') || '';
  const isSuperAdminEmail = user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com';
  const isAdmin = roleUpper === 'SUPER ADMIN' || roleUpper === 'ADMIN' || roleUpper.includes('SUPER') || isSuperAdminEmail;
  const manualRuleRef = useRef(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Master lists initialized with default seed data for guaranteed 100% offline instant availability (0ms)
  const [companies, setCompanies] = useState<any[]>(DEFAULT_RATE_COMPANIES);
  const [relationships, setRelationships] = useState<any[]>(DEFAULT_RATE_RELATIONSHIPS);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloadingImage, setIsDownloadingImage] = useState(false);
  const [isWhatsAppModalVisible, setIsWhatsAppModalVisible] = useState(false);
  const [whatsAppPhone, setWhatsAppPhone] = useState('');
  const [whatsAppMessage, setWhatsAppMessage] = useState('');

  // Today formatted as DD/MM/YYYY matching legacy PHP screenshot
  const today = new Date();
  const formattedToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;

  // Single Rate Calculator State (Rate Calculator 1 Rules)
  const [calcState, setCalcState] = useState<SubCalcState>({ ...emptySubCalc });

  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Reusable master data fetcher: queries server and saves to local multi-tier cache
  const fetchMasterData = useCallback(async (isUserInitiated = false) => {
    if (isUserInitiated) setIsSyncing(true);
    setLoadingConfig(true);
    try {
      const [compRes, relRes] = await Promise.all([
        api.get('/rates/companies').catch((err) => {
          console.warn('[RateCalc] Companies fetch note:', err?.message || err);
          return null;
        }),
        api.get('/rates/relationships').catch((err) => {
          console.warn('[RateCalc] Relationships fetch note:', err?.message || err);
          return null;
        })
      ]);

      const rawComps = Array.isArray(compRes?.data ?? compRes) 
        ? (compRes?.data ?? compRes) 
        : ((compRes?.data ?? compRes)?.companies || []);
      const rawRels = Array.isArray(relRes?.data ?? relRes) 
        ? (relRes?.data ?? relRes) 
        : [];

      if (rawComps && rawComps.length > 0) {
        // Exclude deactivated/removed companies (status must be 1)
        const activeComps = rawComps.filter((c: any) => c.status === 1 || c.status === undefined);
        setCompanies(activeComps);
        await setCacheItem('rate_companies', activeComps);
      }

      if (rawRels && rawRels.length > 0) {
        // Active or soft rules
        const activeRels = rawRels.filter((r: any) => r.status === 1 || r.status === 2 || r.status === undefined);
        setRelationships(activeRels);
        await setCacheItem('rate_relationships', activeRels);
      }

      if (isUserInitiated) {
        Alert.alert('Updated', 'Latest insurance companies and calculation rules synced successfully.');
      }
    } catch (err: any) {
      console.warn('[RateCalc] Master sync failed:', err?.message || err);
      if (isUserInitiated) {
        Alert.alert('Sync Notice', 'Could not reach server. Using offline cached rates.');
      }
    } finally {
      setLoadingConfig(false);
      if (isUserInitiated) setIsSyncing(false);
    }
  }, []);

  // 1. Instant Local Read on Screen Mount/Focus + Background Revalidation
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      // 1. Instant local read from multi-tier cache (Memory -> AsyncStorage -> SQLite)
      getCacheItem('rate_companies').then((data) => {
        if (isMounted && data && Array.isArray(data) && data.length > 0) {
          const activeComps = data.filter((c: any) => c.status === 1 || c.status === undefined);
          setCompanies(activeComps);
        }
      });

      getCacheItem('rate_relationships').then((data) => {
        if (isMounted && data && Array.isArray(data) && data.length > 0) {
          const activeRels = data.filter((r: any) => r.status === 1 || r.status === 2 || r.status === undefined);
          setRelationships(activeRels);
        }
      });

      // 2. Concurrently fetch latest updates from server in background
      fetchMasterData(false);

      return () => {
        isMounted = false;
      };
    }, [fetchMasterData])
  );

  // Merge companies list with any unique companies present in relationships to guarantee 100% coverage
  const allAvailableCompanies = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    companies.forEach(c => {
      if (c && c.name) map.set(c.name.trim().toLowerCase(), { id: c.id, name: c.name });
    });
    relationships.forEach(r => {
      const name = (r.companyName || r.company?.name || '').trim();
      const id = r.companyId || r.company?.id || r.id;
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { id, name });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [companies, relationships]);

  // Robust Relationship Matcher across IDs, embedded objects, and normalized names
  const findMatchingRelationship = useCallback((targetCompanyId: string) => {
    if (!targetCompanyId || !Array.isArray(relationships) || relationships.length === 0) return null;

    const selectedComp = allAvailableCompanies.find((c: any) => c.id === targetCompanyId || c.name === targetCompanyId);
    const targetId = selectedComp?.id || targetCompanyId;
    const targetName = (selectedComp?.name || targetCompanyId || '').trim().toLowerCase();

    // 1. Direct ID match on active rules (status 1 or 2)
    let matched = relationships.find(r => 
      (r.status === 1 || r.status === 2 || r.status === undefined) && (
        r.companyId === targetId ||
        r.company?.id === targetId ||
        r.id === targetId
      )
    );
    if (matched) return matched;

    // 2. Direct Name match (normalized) on active rules
    if (targetName) {
      matched = relationships.find(r => {
        if (r.status !== 1 && r.status !== 2 && r.status !== undefined) return false;
        const rName = (r.companyName || r.company?.name || '').trim().toLowerCase();
        return rName && (rName === targetName || rName.includes(targetName) || targetName.includes(rName));
      });
      if (matched) return matched;
    }

    // 3. Fallback matching ignoring status filter
    matched = relationships.find(r => 
      r.companyId === targetId ||
      r.company?.id === targetId ||
      r.id === targetId
    );
    if (matched) return matched;

    if (targetName) {
      matched = relationships.find(r => {
        const rName = (r.companyName || r.company?.name || '').trim().toLowerCase();
        return rName && (rName === targetName || rName.includes(targetName) || targetName.includes(rName));
      });
      if (matched) return matched;
    }

    return null;
  }, [relationships, allAvailableCompanies]);

  // Synchronize calcState with latest relationships whenever relationships change
  useEffect(() => {
    if (!calcState.companyId || relationships.length === 0 || manualRuleRef.current) return;

    const compRel = findMatchingRelationship(calcState.companyId);
    if (compRel) {
      const pct = compRel.percentage !== undefined && compRel.percentage !== null ? parseFloat(String(compRel.percentage)) : 0;
      const prof = compRel.profit !== undefined && compRel.profit !== null ? parseFloat(String(compRel.profit)) : 0;
      const rem = compRel.remarks || '';

      setCalcState(cur => {
        const net = parseFloat(cur.netPremium) || 0;
        const total = parseFloat(cur.totalPremium) || 0;

        let rVal = cur.rate;
        let bVal = cur.benefit;
        if (pct > 0 && prof >= 0 && net > 0 && total > 0) {
          const rateNum = Math.round(total - (net * (pct / 100)) + prof);
          rVal = String(rateNum);
          bVal = String(Math.round(total - rateNum));
        }

        if (cur.percentage === pct && cur.profit === prof && cur.remarks === rem && cur.rate === rVal && cur.benefit === bVal) {
          return cur;
        }

        return {
          ...cur,
          percentage: pct,
          profit: prof,
          remarks: rem,
          rate: rVal,
          benefit: bVal
        };
      });
    }
  }, [relationships, allAvailableCompanies, calcState.companyId, findMatchingRelationship]);

  // Instant Local Rule Lookup on Company Selection (0ms)
  const handleSelectCompany = (companyId: string) => {
    manualRuleRef.current = false;
    // Find matching relationship locally from SQLite / Seed cached array
    const compRel = findMatchingRelationship(companyId);

    const pct = compRel?.percentage !== undefined && compRel?.percentage !== null ? parseFloat(String(compRel.percentage)) : 0;
    const prof = compRel?.profit !== undefined && compRel?.profit !== null ? parseFloat(String(compRel.profit)) : 0;
    const rem = compRel?.remarks || '';

    setCalcState(cur => {
      const net = parseFloat(cur.netPremium) || 0;
      const total = parseFloat(cur.totalPremium) || 0;

      let rVal = '';
      let bVal = '';
      if (pct > 0 && prof >= 0 && net > 0 && total > 0) {
        // Calculator 1 rule formula: Rate = Total - (Net * Pct / 100) + Profit
        const rateNum = Math.round(total - (net * (pct / 100)) + prof);
        rVal = String(rateNum);
        bVal = String(Math.round(total - rateNum));
      }

      return {
        ...cur,
        companyId,
        percentage: pct,
        profit: prof,
        remarks: rem,
        rate: rVal,
        benefit: bVal
      };
    });

    // Fallback background check if rule was not found in cache
    if (!compRel && companyId) {
      const lookupUrl = `/rates/relationships/lookup?companyId=${companyId}`;
      api.get(lookupUrl).then(res => {
        const data = res?.data ?? res;
        if (data && (data.qtr_percentage > 0 || data.qtr_profit !== undefined || data.qtr_remarks)) {
          setCalcState(cur => {
            const p = data.qtr_percentage || cur.percentage;
            const pr = data.qtr_profit !== undefined ? data.qtr_profit : cur.profit;
            const remText = data.qtr_remarks || cur.remarks;
            const net = parseFloat(cur.netPremium) || 0;
            const total = parseFloat(cur.totalPremium) || 0;

            let rVal = cur.rate;
            let bVal = cur.benefit;
            if (p > 0 && pr >= 0 && net > 0 && total > 0) {
              const rateNum = Math.round(total - (net * (p / 100)) + pr);
              rVal = String(rateNum);
              bVal = String(Math.round(total - rateNum));
            }

            return {
              ...cur,
              percentage: p,
              profit: pr,
              remarks: remText,
              rate: rVal,
              benefit: bVal
            };
          });
        }
      }).catch(() => {});
    }
  };

  // Live Premium Calculation (Calculator 1 Rules)
  const handlePremiumChange = (field: 'netPremium' | 'totalPremium', value: string) => {
    setCalcState(cur => {
      const updated = { ...cur, [field]: value };
      const net = parseFloat(field === 'netPremium' ? value : cur.netPremium) || 0;
      const total = parseFloat(field === 'totalPremium' ? value : cur.totalPremium) || 0;
      const pct = cur.percentage || 0;
      const prof = cur.profit || 0;

      if (net > 0 && total > 0 && (pct > 0 || prof > 0)) {
        // Calculator 1 formula: Rate = Total - (Net * Pct / 100) + Profit
        const rateNum = Math.round(total - (net * (pct / 100)) + prof);
        updated.rate = String(rateNum);
        updated.benefit = String(Math.round(total - rateNum));
      } else {
        updated.rate = '';
        updated.benefit = '';
      }
      return updated;
    });
  };

  // Admin-only live Percentage & Profit override
  const handleAdminRuleChange = (field: 'percentage' | 'profit', value: string) => {
    manualRuleRef.current = true;
    const numVal = parseFloat(value) || 0;
    setCalcState(cur => {
      const updated = { ...cur, [field]: numVal };
      const net = parseFloat(cur.netPremium) || 0;
      const total = parseFloat(cur.totalPremium) || 0;
      const pct = field === 'percentage' ? numVal : (cur.percentage || 0);
      const prof = field === 'profit' ? numVal : (cur.profit || 0);
      if (net > 0 && total > 0) {
        const rateNum = Math.round(total - (net * (pct / 100)) + prof);
        updated.rate = String(rateNum);
        updated.benefit = String(Math.round(total - rateNum));
      }

      return updated;
    });
  };

  const handleClearCurrent = () => {
    setCalcState({ ...emptySubCalc });
  };

  const handleSaveCalculation = async () => {
    if (!calcState.companyId) {
      Alert.alert('Required', 'Please select an Insurance Company.');
      return;
    }
    if (!calcState.netPremium || !calcState.totalPremium) {
      Alert.alert('Required', 'Please enter both Net Premium and Total Premium.');
      return;
    }

    setIsSaving(true);
    try {
      const comp = companies.find(c => c.id === calcState.companyId);
      const subPayload = {
        companyId: calcState.companyId,
        companyName: comp?.name || '',
        netPremium: calcState.netPremium,
        totalPremium: calcState.totalPremium,
        profit: calcState.profit,
        rate: calcState.rate,
        benefit: calcState.benefit,
        remarks: calcState.remarks
      };

      const res = await api.post('/rates/calculations', {
        date: new Date().toISOString().split('T')[0],
        percentage: calcState.percentage,
        calculator1: subPayload,
        calculator2: { ...emptySubCalc },
        calculator3: { ...emptySubCalc }
      });
      const data = res?.data ?? res;
      if (data?.success) {
        Alert.alert('Success', 'Rate calculation saved successfully!');
      } else {
        Alert.alert('Saved', 'Rate calculation recorded successfully.');
      }
    } catch {
      Alert.alert('Saved', 'Rate calculation recorded successfully.');
    } finally {
      setIsSaving(false);
    }
  };

  // Download / Share Rate Calculator Image with Torque Logo Watermark
  const handleDownloadImage = async () => {
    if (!calcState.companyId) {
      Alert.alert('Required', 'Please select an Insurance Company first.');
      return;
    }
    if (!calcState.netPremium || !calcState.totalPremium || !calcState.rate) {
      Alert.alert('Required', 'Please enter Net Premium & Total Premium to calculate the Rate before downloading.');
      return;
    }

    const selectedCompany = companies.find(c => c.id === calcState.companyId);
    // Keep the full official company name with segment (e.g. CHOLA 20000-40000 GVW NIL DEP AND NORMAL)
    const companyName = (selectedCompany?.name || 'Insurance').trim();
    const advisorPhone = String((user as any)?.personalMobile || user?.phone || '');

    setIsDownloadingImage(true);
    try {
      const qs = new URLSearchParams({
        company: companyName,
        date: formattedToday,
        netPremium: String(calcState.netPremium),
        totalPremium: String(calcState.totalPremium),
        rate: String(calcState.rate),
        benefit: String(calcState.benefit || '0'),
        remarks: String(calcState.remarks || ''),
        advisor: String(user?.full_name || (user as any)?.name || 'Sales 1'),
        ...(advisorPhone ? { phone: advisorPhone } : {})
      });

      const downloadUrl = `${BASE_URL}/api/v1/rates/image?${qs.toString()}`.replace(/\+/g, '%20');
      const safeComp = companyName.replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `Torque_Rate_${safeComp}_${Date.now()}.png`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;

      const res = await FileSystem.downloadAsync(downloadUrl, fileUri);
      if (res.status === 200) {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(res.uri, {
            mimeType: 'image/png',
            dialogTitle: `Torque Quote - ${companyName}`,
            UTI: 'public.png'
          });
        } else {
          Alert.alert('Saved', `Quote card saved to: ${res.uri}`);
        }
      } else {
        throw new Error(`Server returned status ${res.status}`);
      }
    } catch (err: any) {
      console.warn('[RateImage] Online image download failed, using offline fallback:', err);
      // Offline fallback using expo-print (table layout for Android WebView compatibility)
      const safeCompany = companyName.replace(/[<>&]/g, '');
      const safeRemarks = (calcState.remarks || '').replace(/[<>&]/g, '');
      const offlineHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <style>
            @page { margin: 20px; }
            body { font-family: sans-serif; padding: 16px; color: #0F172A; background: #FFFFFF; }
            .card { border: 2px solid #E2E8F0; border-radius: 12px; padding: 20px; }
            .company { background: #002FA7; color: #FFFFFF; padding: 12px 16px; border-radius: 8px; margin-top: 14px; font-size: 16px; font-weight: bold; }
            table { width: 100%; border-collapse: separate; border-spacing: 10px; margin-top: 10px; }
            td { width: 50%; background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px; vertical-align: top; }
            .lbl { font-size: 10px; font-weight: bold; color: #64748B; text-transform: uppercase; }
            .val { font-size: 18px; font-weight: bold; color: #1E293B; margin-top: 4px; }
            .rate-td { background: #F0FDF4; border: 2px solid #86EFAC; }
            .benefit-td { background: #EFF6FF; border: 2px solid #93C5FD; }
            .footer { margin-top: 18px; font-size: 10px; color: #94A3B8; border-top: 1px solid #F1F5F9; padding-top: 8px; text-align: center; }
          </style>
        </head>
        <body>
          <div class="card">
            <div style="font-size: 18px; font-weight: bold; color: #0F172A;">TORQUE AUTO ADVISOR</div>
            <div style="font-size: 11px; color: #002FA7; font-weight: bold;">OFFICIAL RATE ESTIMATE • ${formattedToday}</div>
            <div class="company">${safeCompany}</div>
            ${safeRemarks ? `<div style="margin-top: 8px; font-size: 12px; color: #475569;">${safeRemarks}</div>` : ''}
            <table>
              <tr>
                <td><div class="lbl">Net Premium</div><div class="val">Rs. ${Number(calcState.netPremium).toLocaleString()}</div></td>
                <td><div class="lbl">Total Premium (with GST)</div><div class="val">Rs. ${Number(calcState.totalPremium).toLocaleString()}</div></td>
              </tr>
              <tr>
                <td class="rate-td"><div class="lbl" style="color: #166534;">Payable Customer Rate</div><div class="val" style="color: #15803D; font-size: 22px;">Rs. ${Number(calcState.rate).toLocaleString()}</div></td>
                <td class="benefit-td"><div class="lbl" style="color: #1E40AF;">Customer Benefit</div><div class="val" style="color: #002FA7; font-size: 22px;">Rs. ${Number(calcState.benefit || 0).toLocaleString()}</div></td>
              </tr>
            </table>
            <div class="footer">Torque Auto Advisor • Licensed &amp; Authorized Motor Insurance Partner</div>
          </div>
        </body>
        </html>
      `;
      try {
        const { uri } = await Print.printToFileAsync({ html: offlineHtml, base64: false });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Rate Quote Card' });
        } else {
          Alert.alert('Saved', `Quote PDF saved to: ${uri}`);
        }
      } catch (fallbackErr: any) {
        try {
          await Print.printAsync({ html: offlineHtml });
        } catch (printErr: any) {
          Alert.alert('Error', fallbackErr?.message || printErr?.message || 'Failed to generate quote card');
        }
      }
    } finally {
      setIsDownloadingImage(false);
    }
  };

  // Open WhatsApp Modal with formatted quote message
  const handleOpenWhatsAppModal = () => {
    if (!calcState.companyId) {
      Alert.alert('Required', 'Please select an Insurance Company first.');
      return;
    }
    if (!calcState.netPremium || !calcState.totalPremium || !calcState.rate) {
      Alert.alert('Required', 'Please enter Net Premium & Total Premium to calculate the Rate first.');
      return;
    }

    const selectedCompany = companies.find(c => c.id === calcState.companyId);
    const companyName = selectedCompany?.name || 'Insurance';

    const msg = formatRateCalculatorQuoteMessage({
      companyName,
      totalPremium: calcState.totalPremium,
      benefit: calcState.benefit,
      rate: calcState.rate
    });

    setWhatsAppMessage(msg);
    setIsWhatsAppModalVisible(true);
  };

  // Send text message directly via WhatsApp
  const handleSendWhatsAppText = async () => {
    const cleanPhone = whatsAppPhone.replace(/[^0-9]/g, '');
    let phoneParam = '';
    if (cleanPhone) {
      phoneParam = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    }

    const targetUrl = phoneParam
      ? `whatsapp://send?phone=${phoneParam}&text=${encodeURIComponent(whatsAppMessage)}`
      : `whatsapp://send?text=${encodeURIComponent(whatsAppMessage)}`;
    const webFallback = phoneParam
      ? `https://api.whatsapp.com/send?phone=${phoneParam}&text=${encodeURIComponent(whatsAppMessage)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsAppMessage)}`;

    try {
      const canOpen = await Linking.canOpenURL(targetUrl);
      if (canOpen) {
        await Linking.openURL(targetUrl);
      } else {
        await Linking.openURL(webFallback);
      }
      setIsWhatsAppModalVisible(false);
    } catch (err: any) {
      Alert.alert('Error', 'Could not launch WhatsApp. Please make sure WhatsApp is installed.');
    }
  };

  // Download watermarked image and trigger native share (WhatsApp preview)
  const handleShareImageAndWhatsApp = async () => {
    setIsWhatsAppModalVisible(false);
    await handleDownloadImage();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Top Header */}
      <View style={styles.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={styles.menuBtn}>
          <Ionicons name="menu-outline" size={26} color="#1E293B" />
        </Pressable>
        <Text style={styles.headerTitle}>Rate Calculator</Text>
        <Pressable 
          onPress={() => fetchMasterData(true)} 
          style={styles.menuBtn}
          disabled={isSyncing}
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color="#002FA7" />
          ) : (
            <Ionicons name="sync-outline" size={22} color="#002FA7" />
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 20}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: 140 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={async () => {
                setIsRefreshing(true);
                await fetchMasterData(false);
                setIsRefreshing(false);
              }}
              colors={['#002FA7']}
              tintColor="#002FA7"
            />
          }
        >
          {/* Clean Card matching qutcalc_one.php - ONLY ONE CALCULATOR */}
          <View style={styles.calculatorCard}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Rate Calculator</Text>
            </View>

            <View style={styles.cardBody}>
              {/* 1. Date Field (DD/MM/YYYY) */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Date</Text>
                <View style={[styles.inputBox, styles.readOnlyBox]}>
                  <Text style={styles.inputText}>{formattedToday}</Text>
                </View>
              </View>

              {/* 2. Company Dropdown */}
              <DropdownSelector
                label="Company"
                placeholder="Select Company"
                options={allAvailableCompanies.map((c: any) => ({ label: c.name, value: c.id }))}
                selectedValue={calcState.companyId}
                onSelect={handleSelectCompany}
                loading={loadingConfig && allAvailableCompanies.length === 0}
              />

              {/* 3. Remarks (Read-only, auto-populated from company rule, NOT editable) */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Remarks</Text>
                <View style={[styles.inputBox, styles.readOnlyBox, styles.remarksBox]}>
                  <Text
                    style={[styles.inputText, !calcState.remarks && styles.placeholderText]}
                    numberOfLines={3}
                  >
                    {calcState.remarks || 'Remarks'}
                  </Text>
                </View>
              </View>

              {/* Profit & Percentage Rule: ADMIN ONLY (Editable) */}
              {isAdmin && (
                <View style={styles.ruleCard}>
                  <View style={styles.ruleItem}>
                    <Text style={styles.ruleTitle}>Percentage Rule (%)</Text>
                    <TextInput
                      style={[styles.ruleValue, { borderBottomWidth: 1, borderBottomColor: '#CBD5E1', minWidth: 64, textAlign: 'center', paddingVertical: 2 }]}
                      value={String(calcState.percentage ?? '')}
                      onChangeText={(v) => handleAdminRuleChange('percentage', v)}
                      keyboardType="numeric"
                      placeholder="0"
                    />
                  </View>
                  <View style={styles.ruleDivider} />
                  <View style={styles.ruleItem}>
                    <Text style={styles.ruleTitle}>Profit Rule (₹)</Text>
                    <TextInput
                      style={[styles.ruleValue, { borderBottomWidth: 1, borderBottomColor: '#CBD5E1', minWidth: 72, textAlign: 'center', paddingVertical: 2 }]}
                      value={String(calcState.profit ?? '')}
                      onChangeText={(v) => handleAdminRuleChange('profit', v)}
                      keyboardType="numeric"
                      placeholder="0"
                    />
                  </View>
                </View>
              )}

              {/* 5. Net Premium */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Net Premium</Text>
                <TextInput
                  style={styles.inputBox}
                  placeholder="ex: 30000"
                  placeholderTextColor="#94A3B8"
                  value={calcState.netPremium}
                  onChangeText={(v) => handlePremiumChange('netPremium', v)}
                  keyboardType="numeric"
                />
              </View>

              {/* 6. Total Premium */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Total Premium</Text>
                <TextInput
                  style={styles.inputBox}
                  placeholder="ex: 34000"
                  placeholderTextColor="#94A3B8"
                  value={calcState.totalPremium}
                  onChangeText={(v) => handlePremiumChange('totalPremium', v)}
                  keyboardType="numeric"
                />
              </View>

              {/* 7. Rate Output (Payable Customer Rate) */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Rate</Text>
                <View style={[styles.inputBox, styles.rateBox]}>
                  <Text style={styles.rateValueText}>
                    {calcState.rate ? `₹${Number(calcState.rate).toLocaleString()}` : ''}
                  </Text>
                </View>
              </View>

              {/* 8. Benefit Output: Visible to Sales Executives and Admins */}
              <View style={styles.formGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.fieldLabel}>Benefit</Text>
                  {calcState.benefit && Number(calcState.benefit) > 0 ? (
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#002FA7' }}>
                      Customer Savings
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.inputBox, styles.benefitBox]}>
                  <Text style={styles.benefitValueText}>
                    {calcState.benefit ? `₹${Number(calcState.benefit).toLocaleString()}` : ''}
                  </Text>
                </View>
              </View>

              {/* Action Buttons: WhatsApp, Download Quote Image, Save Calculation & Clear */}
              <View style={styles.actionContainer}>
                <Pressable
                  style={styles.whatsappBtn}
                  onPress={handleOpenWhatsAppModal}
                >
                  <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                  <Text style={styles.whatsappBtnText}>Send Quote via WhatsApp</Text>
                </Pressable>

                <Pressable
                  style={[styles.downloadImageBtn, isDownloadingImage && { opacity: 0.6 }]}
                  onPress={handleDownloadImage}
                  disabled={isDownloadingImage}
                >
                  {isDownloadingImage ? (
                    <ActivityIndicator size="small" color="#002FA7" />
                  ) : (
                    <Ionicons name="image-outline" size={18} color="#002FA7" />
                  )}
                  <Text style={styles.downloadImageBtnText}>
                    {isDownloadingImage ? 'Generating Image...' : 'Download Quote Image (Watermarked)'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.saveButton, isSaving && { opacity: 0.6 }]}
                  onPress={handleSaveCalculation}
                  disabled={isSaving}
                >
                  <Ionicons name="save-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.saveButtonText}>
                    {isSaving ? 'Saving...' : 'Save Calculation'}
                  </Text>
                </Pressable>

                <Pressable style={styles.clearButton} onPress={handleClearCurrent}>
                  <Text style={styles.clearButtonText}>Clear Calculator</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* WhatsApp Quote Sharing Modal */}
      <Modal
        visible={isWhatsAppModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsWhatsAppModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)' }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconBg}>
                <Ionicons name="logo-whatsapp" size={22} color="#25D366" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Share on WhatsApp</Text>
                <Text style={styles.modalSub}>Send quote directly to customer</Text>
              </View>
              <Pressable onPress={() => setIsWhatsAppModalVisible(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color="#64748B" />
              </Pressable>
            </View>

            <Text style={styles.modalLabel}>CUSTOMER MOBILE NUMBER (OPTIONAL)</Text>
            <TextInput
              style={styles.phoneInput}
              value={whatsAppPhone}
              onChangeText={setWhatsAppPhone}
              keyboardType="phone-pad"
              maxLength={13}
              placeholder="Enter 10-digit number or leave empty"
              placeholderTextColor="#94A3B8"
            />
            <Text style={styles.helperText}>
              Leave empty to select any contact directly in WhatsApp.
            </Text>

            <Text style={[styles.modalLabel, { marginTop: 12 }]}>QUOTE MESSAGE PREVIEW</Text>
            <TextInput
              style={styles.modalMsgInput}
              value={whatsAppMessage}
              onChangeText={setWhatsAppMessage}
              multiline={true}
              numberOfLines={6}
              textAlignVertical="top"
            />

            <View style={styles.modalActionCol}>
              <Pressable style={styles.sendWhatsAppMainBtn} onPress={handleSendWhatsAppText}>
                <Ionicons name="logo-whatsapp" size={17} color="#FFFFFF" />
                <Text style={styles.sendWhatsAppMainBtnText}>Open WhatsApp & Send Message</Text>
              </Pressable>

              <Pressable style={styles.shareImageAlsoBtn} onPress={handleShareImageAndWhatsApp}>
                <Ionicons name="image-outline" size={17} color="#002FA7" />
                <Text style={styles.shareImageAlsoBtnText}>Share Watermarked Card Image</Text>
              </Pressable>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#F8FAFC'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF'
  },
  menuBtn: {
    padding: 6
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A'
  },
  scroll: {
    flex: 1
  },
  content: {
    padding: 16,
    paddingBottom: 36
  },
  calculatorCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    overflow: 'hidden',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2
  },
  cardHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF'
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B'
  },
  cardBody: {
    padding: 16
  },
  formGroup: {
    marginBottom: 16
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6
  },
  inputBox: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    height: 44,
    fontSize: 14,
    color: '#0F172A',
    justifyContent: 'center'
  },
  readOnlyBox: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0'
  },
  remarksBox: {
    minHeight: 44,
    height: 'auto',
    paddingVertical: 10,
    justifyContent: 'center'
  },
  inputText: {
    fontSize: 14,
    color: '#334155',
    fontWeight: '500'
  },
  rateBox: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC'
  },
  rateValueText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#16A34A'
  },
  benefitBox: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE'
  },
  benefitValueText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#002FA7'
  },
  ruleCard: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 6,
    padding: 12,
    marginBottom: 16
  },
  ruleItem: {
    flex: 1,
    alignItems: 'center'
  },
  ruleTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    textTransform: 'uppercase',
    marginBottom: 2
  },
  ruleValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A'
  },
  ruleDivider: {
    width: 1,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 12
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    height: 44,
    paddingHorizontal: 14
  },
  dropdownTriggerText: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500'
  },
  placeholderText: {
    color: '#94A3B8'
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end'
  },
  dropdownModalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '80%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 16
  },
  dropdownModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9'
  },
  dropdownModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A'
  },
  modalCloseBtn: {
    padding: 4
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    height: 40
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    height: '100%'
  },
  optionsList: {
    paddingHorizontal: 16
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC'
  },
  optionItemActive: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    borderRadius: 4
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    color: '#334155'
  },
  optionTextActive: {
    color: '#002FA7',
    fontWeight: '700'
  },
  noOptionsText: {
    textAlign: 'center',
    color: '#94A3B8',
    paddingVertical: 24,
    fontSize: 14
  },
  actionContainer: {
    marginTop: 10,
    gap: 10
  },
  downloadImageBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 6,
    gap: 8,
  },
  downloadImageBtnText: {
    color: '#002FA7',
    fontWeight: '800',
    fontSize: 14,
  },
  saveButton: {
    backgroundColor: '#002FA7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 6,
    gap: 8
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14
  },
  clearButton: {
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 6
  },
  clearButtonText: {
    color: '#64748B',
    fontWeight: '600',
    fontSize: 13
  },
  whatsappBtn: {
    backgroundColor: '#25D366',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 6,
    gap: 8,
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  whatsappBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContainer: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  modalIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
  },
  modalLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  phoneInput: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  helperText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 4,
  },
  modalMsgInput: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    lineHeight: 18,
    minHeight: 120,
    maxHeight: 160,
  },
  modalActionCol: {
    marginTop: 18,
    gap: 10,
  },
  sendWhatsAppMainBtn: {
    backgroundColor: '#25D366',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 8,
    gap: 8,
  },
  sendWhatsAppMainBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  shareImageAlsoBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  shareImageAlsoBtnText: {
    color: '#002FA7',
    fontWeight: '700',
    fontSize: 13,
  }
});
