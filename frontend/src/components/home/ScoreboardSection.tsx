import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { ErrorRetry, formatCount, formatDate, formatINR, HC, SectionTitle, Skeleton } from './homeUi';

type Period = 'today' | 'month' | 'last_month' | 'all';
type TeamKey = 'sales' | 'operation' | 'renewal';

interface Member {
  userId: string;
  name: string;
  role: string;
  count: number;
  premium: number;
  rank: number;
}
interface TeamScore {
  count: number;
  premium: number;
  members: Member[];
}
interface ScorePolicy {
  id: string;
  policyNumber?: string | null;
  provider?: string | null;
  type?: string | null;
  premium: number;
  count: number;
  createdAt: string;
  clientName?: string | null;
  vehicleNo?: string | null;
  by: string;
  team: TeamKey | 'other';
}
interface Scoreboard {
  periodLabel: string;
  isAdmin: boolean;
  me: { count: number; premium: number; team: TeamKey | 'other'; rank: number | null };
  teams: Record<TeamKey, TeamScore>;
  torque: { count: number; premium: number };
  policies?: ScorePolicy[];
}

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'all', label: 'All time' },
];

const TEAM_META: Record<TeamKey, { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  sales: { label: 'Sales Team', icon: 'trending-up', color: HC.primary, bg: '#EEF2FF' },
  operation: { label: 'Operation Team', icon: 'construct', color: HC.purple, bg: '#F5F3FF' },
  renewal: { label: 'Renewal Team', icon: 'refresh-circle', color: HC.amber, bg: '#FFFBEB' },
};
const TEAM_SHORT: Record<string, string> = { sales: 'Sales', operation: 'Ops', renewal: 'Renewal', other: 'Other' };
const TEAM_KEYS: TeamKey[] = ['sales', 'operation', 'renewal'];
const PAGE = 20;

export default function ScoreboardSection({ refreshKey = 0 }: { refreshKey?: number }) {
  const [period, setPeriod] = useState<Period>('month');
  const [data, setData] = useState<Scoreboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<TeamKey | null>(null);
  const [teamFilter, setTeamFilter] = useState<TeamKey | 'all'>('all');
  const [visible, setVisible] = useState(PAGE);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<Scoreboard>(`/home/scoreboard?period=${period}`);
      setData(res);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load scoreboard');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    setVisible(PAGE);
  }, [teamFilter, period]);

  const isAdmin = !!data?.isAdmin;

  const filteredPolicies = useMemo(() => {
    const list = data?.policies || [];
    return teamFilter === 'all' ? list : list.filter((p) => p.team === teamFilter);
  }, [data?.policies, teamFilter]);

  const periodChips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {PERIODS.map((p) => {
        const active = p.key === period;
        return (
          <Pressable
            key={p.key}
            onPress={() => setPeriod(p.key)}
            style={[styles.chip, active && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Show ${p.label}`}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{p.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const renderMembers = (members: Member[], color: string) =>
    members.length === 0 ? (
      <Text style={styles.emptySmall}>No team members yet</Text>
    ) : (
      <View style={styles.memberList}>
        {members.map((m) => (
          <View key={m.userId} style={styles.memberRow}>
            <View style={[styles.rankBadge, m.rank <= 3 && { backgroundColor: color }]}>
              <Text style={[styles.rankText, m.rank <= 3 && { color: HC.white }]}>{m.rank}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName} numberOfLines={1}>{m.name}</Text>
              {!!m.role && <Text style={styles.memberRole} numberOfLines={1}>{m.role}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.memberCount}>{formatCount(m.count)}</Text>
              <Text style={styles.memberPremium}>{formatINR(m.premium)}</Text>
            </View>
          </View>
        ))}
      </View>
    );

  const renderTeam = (key: TeamKey) => {
    if (!data) return null;
    const t = data.teams?.[key] || { count: 0, premium: 0, members: [] };
    const meta = TEAM_META[key];
    const open = isAdmin || expanded === key;
    return (
      <View key={key} style={styles.card}>
        <Pressable
          onPress={() => !isAdmin && setExpanded(open ? null : key)}
          disabled={isAdmin}
          style={styles.teamHead}
          accessibilityRole={isAdmin ? undefined : 'button'}
          accessibilityState={isAdmin ? undefined : { expanded: open }}
          accessibilityLabel={`${meta.label}: ${formatCount(t.count)} policies, ${formatINR(t.premium)} premium`}
        >
          <View style={[styles.teamIcon, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={20} color={meta.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.teamLabel}>{meta.label}</Text>
            <Text style={styles.teamSub}>
              {formatINR(t.premium)} · {t.members.length} members
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.bigCount, { color: meta.color }]}>{formatCount(t.count)}</Text>
            <Text style={styles.unit}>policies</Text>
          </View>
          {!isAdmin && (
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={HC.light} style={{ marginLeft: 8 }} />
          )}
        </Pressable>
        {open && renderMembers(t.members, meta.color)}
      </View>
    );
  };

  const renderBody = () => {
    if (!data && loading) {
      return (
        <View style={{ gap: 10 }}>
          <Skeleton style={{ height: 96, borderRadius: 20 }} />
          <Skeleton style={{ height: 72, borderRadius: 20 }} />
          <Skeleton style={{ height: 72, borderRadius: 20 }} />
        </View>
      );
    }
    if (!data) return <ErrorRetry message={error || 'Could not load scoreboard'} onRetry={load} />;

    const me = data.me || { count: 0, premium: 0, team: 'other', rank: null };
    return (
      <View style={{ gap: 10, opacity: loading ? 0.6 : 1 }}>
        {error ? <ErrorRetry message={error} onRetry={load} /> : null}

        {!isAdmin && (
          <View
            style={[styles.card, styles.meCard]}
            accessible
            accessibilityLabel={`My score: ${formatCount(me.count)} policies, ${formatINR(me.premium)} premium${
              me.rank ? `, rank ${me.rank} in ${TEAM_SHORT[me.team]}` : ''
            }`}
          >
            <View style={styles.meDecor} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={styles.meTag}>
                <Ionicons name="person" size={11} color={HC.white} />
                <Text style={styles.meTagText}>MY SCORE · {data.periodLabel?.toUpperCase()}</Text>
              </View>
              {me.rank ? (
                <View style={styles.rankChip}>
                  <Ionicons name="trophy" size={12} color="#FBBF24" />
                  <Text style={styles.rankChipText}>
                    #{me.rank} in {TEAM_SHORT[me.team] || 'team'}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 10, gap: 8 }}>
              <Text style={styles.meCount}>{formatCount(me.count)}</Text>
              <Text style={styles.meUnit}>policies</Text>
            </View>
            <Text style={styles.mePremium}>{formatINR(me.premium)} premium</Text>
          </View>
        )}

        {TEAM_KEYS.map(renderTeam)}

        <View
          style={[styles.card, styles.torqueCard]}
          accessible
          accessibilityLabel={`Torque overall: ${formatCount(data.torque?.count)} policies, ${formatINR(data.torque?.premium)} premium`}
        >
          <View style={[styles.teamIcon, { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
            <Ionicons name="flash" size={20} color="#FBBF24" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.teamLabel, { color: HC.white }]}>Torque Overall</Text>
            <Text style={[styles.teamSub, { color: '#CBD5E1' }]}>{formatINR(data.torque?.premium)} premium</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.bigCount, { color: HC.white }]}>{formatCount(data.torque?.count)}</Text>
            <Text style={[styles.unit, { color: '#CBD5E1' }]}>policies</Text>
          </View>
        </View>

        {isAdmin && (
          <View style={[styles.card, { padding: 14 }]}>
            <Text style={styles.teamLabel}>Policies</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { marginTop: 10 }]}>
              {(['all', ...TEAM_KEYS] as const).map((k) => {
                const active = teamFilter === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setTeamFilter(k)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {k === 'all' ? 'All teams' : TEAM_SHORT[k]}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {filteredPolicies.length === 0 ? (
              <Text style={styles.emptySmall}>No policies in this period</Text>
            ) : (
              filteredPolicies.slice(0, visible).map((p) => (
                <View key={p.id} style={styles.policyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.policyClient} numberOfLines={1}>
                      {p.clientName || 'Unknown client'}
                      {p.vehicleNo ? <Text style={styles.policyVehicle}>  {p.vehicleNo}</Text> : null}
                    </Text>
                    <Text style={styles.policyMeta} numberOfLines={1}>
                      {[p.provider, p.type].filter(Boolean).join(' · ') || p.policyNumber || '—'}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <Text style={styles.policyBy} numberOfLines={1}>{p.by}</Text>
                      <View
                        style={[
                          styles.teamChip,
                          { backgroundColor: p.team !== 'other' ? TEAM_META[p.team].bg : HC.surface },
                        ]}
                      >
                        <Text
                          style={[
                            styles.teamChipText,
                            { color: p.team !== 'other' ? TEAM_META[p.team].color : HC.muted },
                          ]}
                        >
                          {TEAM_SHORT[p.team] || 'Other'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.policyPremium}>{formatINR(p.premium)}</Text>
                    <Text style={styles.policyDate}>{formatDate(p.createdAt)}</Text>
                  </View>
                </View>
              ))
            )}
            {filteredPolicies.length > visible && (
              <Pressable
                onPress={() => setVisible((v) => v + PAGE)}
                style={styles.moreBtn}
                accessibilityRole="button"
                accessibilityLabel="Show more policies"
              >
                <Text style={styles.moreText}>Show more ({filteredPolicies.length - visible})</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.wrap}>
      <SectionTitle title="Scoreboard" right={data?.periodLabel ? <Text style={styles.period}>{data.periodLabel}</Text> : null} />
      {periodChips}
      <View style={{ marginTop: 12 }}>{renderBody()}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 20 },
  period: { color: HC.muted, fontSize: 12, fontWeight: '600' },
  chips: { gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: HC.white,
    borderWidth: 1,
    borderColor: HC.border,
  },
  chipActive: { backgroundColor: HC.primary, borderColor: HC.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: HC.muted },
  chipTextActive: { color: HC.white },
  card: {
    backgroundColor: HC.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: HC.border,
    overflow: 'hidden',
  },
  meCard: { backgroundColor: HC.primary, borderColor: HC.primary, padding: 16 },
  meDecor: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.08)',
    right: -40,
    bottom: -60,
  },
  meTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  meTagText: { color: HC.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  rankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15,23,42,0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rankChipText: { color: HC.white, fontSize: 11, fontWeight: '800' },
  meCount: { color: HC.white, fontSize: 38, fontWeight: '900', lineHeight: 42 },
  meUnit: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '700', marginBottom: 6 },
  mePremium: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600', marginTop: 2 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  teamIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  teamLabel: { fontSize: 15, fontWeight: '800', color: HC.ink },
  teamSub: { fontSize: 12, color: HC.muted, marginTop: 2 },
  bigCount: { fontSize: 24, fontWeight: '900' },
  unit: { fontSize: 10, color: HC.muted, fontWeight: '600' },
  torqueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: HC.ink,
    borderColor: HC.ink,
  },
  memberList: { borderTopWidth: 1, borderTopColor: HC.border, paddingHorizontal: 14, paddingVertical: 6 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rankBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: HC.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontSize: 12, fontWeight: '800', color: HC.muted },
  memberName: { fontSize: 13.5, fontWeight: '700', color: HC.ink },
  memberRole: { fontSize: 11, color: HC.muted },
  memberCount: { fontSize: 15, fontWeight: '800', color: HC.ink },
  memberPremium: { fontSize: 11, color: HC.muted },
  emptySmall: { color: HC.muted, fontSize: 12, padding: 14, textAlign: 'center' },
  policyRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: HC.border,
    marginTop: 4,
  },
  policyClient: { fontSize: 14, fontWeight: '700', color: HC.ink },
  policyVehicle: { fontSize: 12, fontWeight: '700', color: HC.muted },
  policyMeta: { fontSize: 12, color: HC.muted, marginTop: 2 },
  policyBy: { fontSize: 11.5, color: HC.ink, fontWeight: '600', maxWidth: 160 },
  teamChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  teamChipText: { fontSize: 10, fontWeight: '800' },
  policyPremium: { fontSize: 14, fontWeight: '800', color: HC.green },
  policyDate: { fontSize: 11, color: HC.muted, marginTop: 2 },
  moreBtn: { marginTop: 8, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: '#EFF6FF' },
  moreText: { color: HC.primary, fontWeight: '700', fontSize: 13 },
});
