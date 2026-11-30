"use client"

import React, { useState, useEffect, useCallback } from 'react'
import { fetchApi } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Clock, Coffee, Briefcase, UserCheck, Wrench, Package, UserPlus, CheckCircle2, Lock
} from 'lucide-react'

const MAINTENANCE_CATEGORIES = [
  'Fan is not working',
  'AC is not working',
  'Water is not coming',
  'Safai / Cleaning Related',
  'Light / Electrical Issue',
  'Plumbing / Washroom',
  'Internet / Computer / Printer',
  'Furniture / Desk / Chair',
  'Other',
]

export default function HrWorkspacePanel() {
  const { user } = useAuth()
  const roleUpper = (user?.role?.name || (typeof user?.role === 'string' ? user.role : '') || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isHr = roleUpper.includes('HR')
  const canManageRequests = isSuperAdmin || isManager || isHr

  const [subTab, setSubTab] = useState<'swipes' | 'maintenance' | 'stationery' | 'referral' | 'queue'>('swipes')
  const [swipes, setSwipes] = useState<any[]>([])
  const [allSwipes, setAllSwipes] = useState<any[]>([])
  const [swipeNote, setSwipeNote] = useState('')
  const [swipeBusy, setSwipeBusy] = useState(false)
  const [banner, setBanner] = useState('')

  // Maintenance / Safai
  const [maintCategory, setMaintCategory] = useState(MAINTENANCE_CATEGORIES[0])
  const [maintDesc, setMaintDesc] = useState('')

  // Stationery
  const [statItem, setStatItem] = useState('')
  const [statQty, setStatQty] = useState('1')
  const [statDesc, setStatDesc] = useState('')

  // Referral
  const [refName, setRefName] = useState('')
  const [refPhone, setRefPhone] = useState('')
  const [refRole, setRefRole] = useState('')
  const [refDesc, setRefDesc] = useState('')

  // HR/Manager/Super Admin Queue
  const [requests, setRequests] = useState<any[]>([])
  const [queueFilter, setQueueFilter] = useState<'ALL' | 'maintenance' | 'stationery' | 'referral'>('ALL')
  const [reqBusy, setReqBusy] = useState(false)

  const loadSwipes = useCallback(async () => {
    try {
      const mine = await fetchApi('/api/v1/hr/swipes')
      setSwipes(mine?.items || [])
      if (canManageRequests) {
        const all = await fetchApi('/api/v1/hr/swipes?all=1')
        setAllSwipes(all?.items || [])
      }
    } catch {}
  }, [canManageRequests])

  const loadRequests = useCallback(async () => {
    if (!canManageRequests) return
    try {
      const qs = queueFilter !== 'ALL' ? `?type=${queueFilter}` : ''
      const res = await fetchApi(`/api/v1/hr/requests${qs}`)
      setRequests(res?.items || [])
    } catch {}
  }, [canManageRequests, queueFilter])

  useEffect(() => {
    loadSwipes()
    loadRequests()
  }, [loadSwipes, loadRequests])

  const handleSwipe = async (swipeType: string) => {
    if ((swipeType === 'outdoor_duty' || swipeType === 'personal_work') && !swipeNote.trim()) {
      alert('Please enter a short reason/destination in the Note box first.')
      return
    }
    setSwipeBusy(true)
    setBanner('')
    try {
      await fetchApi('/api/v1/hr/swipes', {
        method: 'POST',
        body: JSON.stringify({ swipeType, note: swipeNote.trim() }),
      })
      setSwipeNote('')
      setBanner(`Recorded ${swipeType.replace('_', ' ').toUpperCase()} at ${new Date().toLocaleTimeString('en-IN')}`)
      loadSwipes()
    } catch (e: any) {
      alert(e?.message || 'Failed to record swipe')
    } finally {
      setSwipeBusy(false)
    }
  }

  const handleSubmitRequest = async (type: 'maintenance' | 'stationery' | 'referral') => {
    setReqBusy(true)
    setBanner('')
    try {
      const payload =
        type === 'maintenance'
          ? { requestType: 'maintenance', category: maintCategory, description: maintDesc }
          : type === 'stationery'
          ? { requestType: 'stationery', title: statItem, quantity: statQty, description: statDesc }
          : { requestType: 'referral', title: refName, phone: refPhone, category: refRole, description: refDesc }

      await fetchApi('/api/v1/hr/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (type === 'maintenance') setMaintDesc('')
      if (type === 'stationery') {
        setStatItem('')
        setStatQty('1')
        setStatDesc('')
      }
      if (type === 'referral') {
        setRefName('')
        setRefPhone('')
        setRefRole('')
        setRefDesc('')
      }
      setBanner('Submitted! Visible to HR, Manager, and Super Admin.')
      if (canManageRequests) loadRequests()
    } catch (e: any) {
      alert(e?.message || 'Failed to submit request')
    } finally {
      setReqBusy(false)
    }
  }

  const updateStatus = async (id: string, status: string) => {
    try {
      await fetchApi('/api/v1/hr/requests', {
        method: 'PATCH',
        body: JSON.stringify({ id, status }),
      })
      loadRequests()
    } catch {}
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-black text-slate-900">HR Daily Swipes &amp; Staff Requests</h2>
          <p className="text-xs text-slate-500">
            Punch In/Out, Lunch Break, Out Door Duty, Personal Work, Maintenance/Safai, Stationery &amp; Referrals
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'swipes', label: 'Swipes & Duty' },
            { id: 'maintenance', label: 'Maintenance / Safai' },
            { id: 'stationery', label: 'Stationery & Equipment' },
            { id: 'referral', label: 'Refer Employee' },
            ...(canManageRequests ? [{ id: 'queue', label: `HR/Manager Queue (${requests.length})` }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                subTab === t.id
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {banner && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={15} /> {banner}
        </div>
      )}

      {/* SWIPES */}
      {subTab === 'swipes' && (
        <div className="space-y-4">
          <input
            type="text"
            value={swipeNote}
            onChange={(e) => setSwipeNote(e.target.value)}
            placeholder="Reason / Destination (required for Out Door Duty & Personal Work)..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium outline-none focus:border-blue-600"
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('punch_in')}
              className="p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <Clock size={16} /> Punch In
            </button>
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('punch_out')}
              className="p-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <Clock size={16} /> Punch Out
            </button>
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('lunch_out')}
              className="p-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <Coffee size={16} /> Lunch Out
            </button>
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('lunch_in')}
              className="p-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <Coffee size={16} /> Lunch In
            </button>
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('outdoor_duty')}
              className="p-3 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <Briefcase size={16} /> Out Door Duty
            </button>
            <button
              type="button"
              disabled={swipeBusy}
              onClick={() => handleSwipe('personal_work')}
              className="p-3 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-black flex flex-col items-center gap-1 cursor-pointer"
            >
              <UserCheck size={16} /> Personal Work
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-black text-slate-600 uppercase">Your Today&apos;s Swipes</h3>
            {swipes.length === 0 ? (
              <p className="text-xs text-slate-400">No swipes recorded today yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {swipes.map((s) => (
                  <div key={s.id} className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <span className="font-black text-slate-800">{s.swipeType.replace('_', ' ').toUpperCase()}</span>
                    <span className="text-slate-500 ml-1.5">
                      {new Date(s.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {s.note && <span className="text-blue-700 ml-1.5">({s.note})</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {canManageRequests && allSwipes.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-black text-slate-600 uppercase">All Staff Swipes Today (HR/Manager/Super Admin)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {allSwipes.map((s) => (
                  <div key={s.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex justify-between">
                    <div>
                      <div className="font-black text-slate-900">{s.userName}</div>
                      <div className="text-slate-600">{s.swipeType.replace('_', ' ').toUpperCase()} {s.note ? `• ${s.note}` : ''}</div>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      {new Date(s.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MAINTENANCE / SAFAI */}
      {subTab === 'maintenance' && (
        <div className="space-y-3 max-w-xl">
          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
            <Wrench size={14} className="text-amber-600" />
            Maintenance &amp; Safai Related Complaint (Visible only to HR, Manager &amp; Super Admin)
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Issue Type *</label>
            <select
              value={maintCategory}
              onChange={(e) => setMaintCategory(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-blue-600"
            >
              {MAINTENANCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Description</label>
            <textarea
              rows={3}
              value={maintDesc}
              onChange={(e) => setMaintDesc(e.target.value)}
              placeholder="Describe exact location, floor, cabin, or issue details..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="button"
            disabled={reqBusy}
            onClick={() => handleSubmitRequest('maintenance')}
            className="px-4 py-2.5 bg-blue-700 text-white rounded-xl text-xs font-black cursor-pointer"
          >
            {reqBusy ? 'Submitting...' : 'Submit Maintenance / Safai Query'}
          </button>
        </div>
      )}

      {/* STATIONERY */}
      {subTab === 'stationery' && (
        <div className="space-y-3 max-w-xl">
          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
            <Package size={14} className="text-blue-600" />
            Stationery Stock &amp; Equipment Requirement
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Item / Equipment *</label>
              <input
                type="text"
                value={statItem}
                onChange={(e) => setStatItem(e.target.value)}
                placeholder="e.g. A4 Paper, Pen, Mouse, Printer Ink..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Quantity</label>
              <input
                type="text"
                value={statQty}
                onChange={(e) => setStatQty(e.target.value)}
                placeholder="e.g. 2"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Description / Purpose</label>
            <textarea
              rows={2}
              value={statDesc}
              onChange={(e) => setStatDesc(e.target.value)}
              placeholder="Optional details..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={reqBusy}
            onClick={() => handleSubmitRequest('stationery')}
            className="px-4 py-2.5 bg-blue-700 text-white rounded-xl text-xs font-black cursor-pointer"
          >
            {reqBusy ? 'Submitting...' : 'Request Stationery / Equipment'}
          </button>
        </div>
      )}

      {/* REFER EMPLOYEE */}
      {subTab === 'referral' && (
        <div className="space-y-3 max-w-xl">
          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
            <UserPlus size={14} className="text-emerald-600" />
            Refer an Employee (Any staff can refer; visible to HR, Manager &amp; Super Admin)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Candidate Name *</label>
              <input
                type="text"
                value={refName}
                onChange={(e) => setRefName(e.target.value)}
                placeholder="Full Name"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Phone Number *</label>
              <input
                type="text"
                value={refPhone}
                onChange={(e) => setRefPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Role / Department</label>
            <input
              type="text"
              value={refRole}
              onChange={(e) => setRefRole(e.target.value)}
              placeholder="e.g. Sales Executive, Telecaller, Backoffice..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Description / Experience Notes</label>
            <textarea
              rows={2}
              value={refDesc}
              onChange={(e) => setRefDesc(e.target.value)}
              placeholder="Experience, city, or reference notes..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={reqBusy}
            onClick={() => handleSubmitRequest('referral')}
            className="px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-black cursor-pointer"
          >
            {reqBusy ? 'Submitting...' : 'Submit Employee Referral'}
          </button>
        </div>
      )}

      {/* HR / MANAGER / SUPER ADMIN QUEUE */}
      {subTab === 'queue' && canManageRequests && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Lock size={13} className="text-slate-400" />
            <span className="text-[11px] font-bold text-slate-500">Visible only to HR, Manager &amp; Super Admin:</span>
            {(['ALL', 'maintenance', 'stationery', 'referral'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setQueueFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  queueFilter === f ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
          {requests.length === 0 ? (
            <p className="text-xs text-slate-400">No requests in queue.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {requests.map((r) => (
                <div key={r.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-black text-[10px] uppercase">
                      {r.requestType}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">By {r.userName}</span>
                  </div>
                  <div className="font-black text-slate-900">
                    {r.category || r.title} {r.quantity ? `(Qty: ${r.quantity})` : ''} {r.phone ? `• ${r.phone}` : ''}
                  </div>
                  {r.description && <p className="text-slate-600">{r.description}</p>}
                  <div className="flex items-center gap-2 pt-1">
                    {(['pending', 'in_progress', 'resolved'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateStatus(r.id, st)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                          r.status === st
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {st.replace('_', ' ').toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
