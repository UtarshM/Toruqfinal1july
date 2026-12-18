'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Camera } from 'lucide-react'
import { fetchApi } from '@/lib/api'
import { Panel, PanelHeader, Th, StateRow, ErrorBanner, FilterChips, Modal, inputCls, btnGhost, errMsg } from './hrUi'

type PersonStatus = 'working' | 'on_break' | 'outdoor' | 'left' | 'not_in' | 'on_leave'
type Person = { userId: string; fullName: string; role: string; status: PersonStatus; firstIn: string | null; late: boolean }
type RoleRow = { role: string; total: number; checkedIn: number; notIn: number; onLeave: number }
type Dashboard = {
  date: string
  holiday: string | null | boolean
  weekOff: boolean
  total: number
  checkedIn: number
  working: number
  onBreak: number
  outdoor: number
  left: number
  notIn: number
  onLeave: number
  late: number
  onTime: number
  pendingApprovals: number
  byRole: RoleRow[]
  people: Person[]
}
type Swipe = {
  id: string
  userName: string
  swipeType: string
  note: string | null
  createdAt: string
  hasPhoto?: boolean
  distance?: number | null
  source?: string | null
}

export const istTime = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '—'

const STATUS_LABEL: Record<PersonStatus, string> = {
  working: 'Working',
  on_break: 'On break',
  outdoor: 'Outdoor',
  left: 'Left',
  not_in: 'Not in',
  on_leave: 'On leave',
}
const STATUS_STYLE: Record<PersonStatus, string> = {
  working: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  on_break: 'bg-amber-50 text-amber-700 border-amber-200',
  outdoor: 'bg-sky-50 text-sky-700 border-sky-200',
  left: 'bg-slate-100 text-slate-600 border-slate-200',
  not_in: 'bg-rose-50 text-rose-700 border-rose-200',
  on_leave: 'bg-violet-50 text-violet-700 border-violet-200',
}

function StatCard({ label, value, tone, onClick }: { label: string; value: React.ReactNode; tone: string; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">{label}</p>
      <p className={`text-2xl font-black mt-1 ${tone}`}>{value}</p>
    </>
  )
  const cls = 'bg-white rounded-2xl border border-gray-100 shadow-sm p-4 text-left'
  return onClick ? (
    <button onClick={onClick} className={`${cls} hover:border-blue-300 hover:shadow transition-all cursor-pointer`}>
      {body}
      <p className="text-[10px] font-bold text-blue-600 mt-1">Open approvals →</p>
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export default function TodayTab({ onOpenApprovals }: { onOpenApprovals: () => void }) {
  const [data, setData] = useState<Dashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState<PersonStatus | 'all'>('all')
  const [search, setSearch] = useState('')

  const [swipes, setSwipes] = useState<Swipe[]>([])
  const [swipesError, setSwipesError] = useState('')
  const [photo, setPhoto] = useState<{ name: string; url: string } | null>(null)
  const [photoBusy, setPhotoBusy] = useState<string | null>(null)

  const load = useCallback(() => {
    fetchApi('/api/v1/hr/dashboard')
      .then((res) => {
        setData(res)
        setError('')
      })
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoading(false))
    fetchApi('/api/v1/hr/swipes?all=1')
      .then((res) => {
        setSwipes(res?.items || [])
        setSwipesError('')
      })
      .catch((e) => setSwipesError(errMsg(e)))
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load])

  const people = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.people || []).filter(
      (p) =>
        (statusFilter === 'all' || p.status === statusFilter) &&
        (!q || p.fullName?.toLowerCase().includes(q) || p.role?.toLowerCase().includes(q))
    )
  }, [data, statusFilter, search])

  const openPhoto = async (s: Swipe) => {
    setPhotoBusy(s.id)
    try {
      const res = await fetchApi(`/api/v1/hr/swipes/photo?id=${encodeURIComponent(s.id)}`)
      if (res?.url) setPhoto({ name: `${s.userName} · ${s.swipeType.replace('_', ' ')} · ${istTime(s.createdAt)}`, url: res.url })
    } catch (e) {
      setSwipesError(errMsg(e))
    } finally {
      setPhotoBusy(null)
    }
  }

  if (loading && !data) {
    return (
      <Panel>
        <div className="p-12 text-center text-sm font-medium text-gray-500">Loading today&apos;s attendance…</div>
      </Panel>
    )
  }

  if (!data) {
    return (
      <Panel>
        <ErrorBanner message={error || 'Could not load the dashboard.'} />
        <div className="p-6 text-center">
          <button className={btnGhost} onClick={() => { setLoading(true); load() }}>Retry</button>
        </div>
      </Panel>
    )
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={`Refresh failed: ${error}`} onClose={() => setError('')} />}

      {(data.holiday || data.weekOff) && (
        <div className="px-4 py-3 bg-violet-50 border border-violet-200 text-violet-700 rounded-xl text-xs font-bold">
          {data.holiday ? `Holiday today${typeof data.holiday === 'string' ? `: ${data.holiday}` : ''}` : 'Weekly off today'}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <StatCard label="Checked in" value={`${data.checkedIn}/${data.total}`} tone="text-emerald-600" />
        <StatCard label="Not in yet" value={data.notIn} tone="text-rose-600" />
        <StatCard label="On leave" value={data.onLeave} tone="text-violet-600" />
        <StatCard label="Late" value={data.late} tone="text-amber-600" />
        <StatCard label="On break" value={data.onBreak} tone="text-amber-500" />
        <StatCard label="Outdoor" value={data.outdoor} tone="text-sky-600" />
        <StatCard label="Pending approvals" value={data.pendingApprovals} tone="text-blue-600" onClick={onOpenApprovals} />
      </div>

      <Panel>
        <PanelHeader>
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">By role</h3>
          <span className="text-[11px] font-bold text-gray-400">Auto-refreshes every minute</span>
        </PanelHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <Th>Role</Th>
                <Th right>Total</Th>
                <Th right>Checked in</Th>
                <Th right>Not in</Th>
                <Th right>On leave</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data.byRole.length === 0 ? (
                <StateRow colSpan={5} kind="empty" text="No staff found." />
              ) : (
                data.byRole.map((r) => (
                  <tr key={r.role} className="text-sm">
                    <td className="px-6 py-3 font-bold text-gray-900">{r.role || '—'}</td>
                    <td className="px-6 py-3 text-right font-medium text-gray-600">{r.total}</td>
                    <td className="px-6 py-3 text-right font-bold text-emerald-600">{r.checkedIn}</td>
                    <td className="px-6 py-3 text-right font-bold text-rose-600">{r.notIn}</td>
                    <td className="px-6 py-3 text-right font-bold text-violet-600">{r.onLeave}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <PanelHeader>
          <FilterChips
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: `All (${data.people.length})` },
              ...(Object.keys(STATUS_LABEL) as PersonStatus[]).map((s) => ({
                value: s,
                label: `${STATUS_LABEL[s]} (${data.people.filter((p) => p.status === s).length})`,
              })),
            ]}
          />
          <input className={`${inputCls} sm:w-64`} placeholder="Search name or role…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </PanelHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <Th>Employee</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>First in (IST)</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {people.length === 0 ? (
                <StateRow colSpan={4} kind="empty" text="No one matches this filter." />
              ) : (
                people.map((p) => (
                  <tr key={p.userId} className="text-sm">
                    <td className="px-6 py-3 font-bold text-gray-900">{p.fullName}</td>
                    <td className="px-6 py-3 font-medium text-gray-600">{p.role || '—'}</td>
                    <td className="px-6 py-3">
                      <span className={`px-3 py-1 border rounded-full text-[10px] font-black uppercase tracking-wider ${STATUS_STYLE[p.status] || ''}`}>
                        {STATUS_LABEL[p.status] || p.status}
                      </span>
                    </td>
                    <td className="px-6 py-3 font-medium text-gray-700">
                      {istTime(p.firstIn)}
                      {p.late && (
                        <span className="ml-2 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-[9px] font-black uppercase">Late</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <PanelHeader>
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Today&apos;s punches</h3>
        </PanelHeader>
        {swipesError && <ErrorBanner message={swipesError} onClose={() => setSwipesError('')} />}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <Th>Employee</Th>
                <Th>Punch</Th>
                <Th>Time (IST)</Th>
                <Th>Distance</Th>
                <Th>Photo</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {swipes.length === 0 ? (
                <StateRow colSpan={5} kind="empty" text="No punches recorded today yet." />
              ) : (
                swipes.map((s) => (
                  <tr key={s.id} className="text-sm">
                    <td className="px-6 py-3 font-bold text-gray-900">{s.userName}</td>
                    <td className="px-6 py-3 font-medium text-gray-700">
                      {s.swipeType.replace('_', ' ').toUpperCase()}
                      {s.source && s.source !== 'mobile' && s.source !== 'app' && (
                        <span className="ml-2 px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200 rounded-full text-[9px] font-black uppercase">
                          {s.source}
                        </span>
                      )}
                      {s.note && <span className="block text-[11px] text-gray-400">{s.note}</span>}
                    </td>
                    <td className="px-6 py-3 font-medium text-gray-700">{istTime(s.createdAt)}</td>
                    <td className="px-6 py-3 font-medium text-gray-600">{s.distance != null ? `${Math.round(Number(s.distance))} m` : '—'}</td>
                    <td className="px-6 py-3">
                      {s.hasPhoto ? (
                        <button
                          onClick={() => openPhoto(s)}
                          disabled={photoBusy === s.id}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer disabled:opacity-50"
                          aria-label="View punch photo"
                          title="View punch photo"
                        >
                          <Camera size={16} />
                        </button>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {photo && (
        <Modal title="Punch photo" onClose={() => setPhoto(null)}>
          <p className="text-xs font-bold text-gray-500">{photo.name}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={photo.url} alt={photo.name} className="w-full rounded-2xl border border-gray-100" />
        </Modal>
      )}
    </div>
  )
}
