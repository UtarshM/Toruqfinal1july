"use client"
import React, { useState, useEffect } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import ClaimForm from '@/components/claims/ClaimForm'
import ClaimDetails from '@/components/claims/ClaimDetails'
import { VEHICLE_CATEGORIES, pendingFields } from '@/components/claims/claimFields'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import {
  FileText, Clock, CheckCircle2, AlertCircle, Search, Plus,
  Download, Eye, Pencil, Trash2, Phone, DollarSign, RefreshCw, Filter
} from 'lucide-react'

export default function ClaimsPage() {
  const [claims, setClaims] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [coverageFilter, setCoverageFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const [selectedClaim, setSelectedClaim] = useState<any>(null)
  /** Open form: 'new', or the claim being completed */
  const [formFor, setFormFor] = useState<any>(null)

  // Current logged in user info for Google-form style email record
  const [userEmail, setUserEmail] = useState('')

  useEffect(() => {
    fetchData()
    loadCurrentUser()
  }, [])

  const loadCurrentUser = () => {
    try {
      const stored = localStorage.getItem('toque_user_profile') || localStorage.getItem('torque_user')
      if (stored) {
        const u = JSON.parse(stored)
        if (u.email) {
          setUserEmail(u.email)
        }
      }
    } catch {}
  }

  const fetchData = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== 'all') params.append('status', statusFilter)
      if (categoryFilter !== 'all') params.append('vehicleCategory', categoryFilter)
      if (coverageFilter !== 'all') params.append('claimCoverageType', coverageFilter)
      if (search.trim()) params.append('search', search.trim())

      const res = await fetchApi(`/api/v1/claims?${params.toString()}`)
      setClaims(Array.isArray(res) ? res : [])
    } catch (error) {
      console.error('Failed to fetch claims:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timeout = setTimeout(() => {
      fetchData()
    }, 300)
    return () => clearTimeout(timeout)
  }, [search, categoryFilter, coverageFilter, statusFilter])

  const handleStatusChange = async (claimId: string, newStatus: string) => {
    try {
      await fetchApi('/api/v1/claims', {
        method: 'PATCH',
        body: JSON.stringify({ id: claimId, status: newStatus })
      })
      setClaims(prev => prev.map(c => c.id === claimId ? { ...c, status: newStatus } : c))
    } catch (err: any) {
      alert(err.message || 'Failed to update status')
    }
  }

  const handleDelete = async (claimId: string) => {
    if (!confirm('Are you sure you want to delete this claim record?')) return
    try {
      await fetchApi(`/api/v1/claims?id=${claimId}`, { method: 'DELETE' })
      setClaims(prev => prev.filter(c => c.id !== claimId))
    } catch (err: any) {
      alert(err.message || 'Failed to delete claim')
    }
  }

  const exportToCSV = () => {
    if (claims.length === 0) {
      alert('No claim records to export.')
      return
    }

    const headers = [
      'Claim ID',
      'Vehicle Reg Number',
      'Vehicle Category',
      'Insurance Company',
      'Contact Person',
      'Contact Mobile',
      'Email',
      'Accident Date',
      'Accident Time',
      'Accident Location',
      'Coverage (OD/TP)',
      'Claim Number',
      'Surveyor Name',
      'Surveyor Mobile',
      'Garage Name & Address',
      'Garage Contact Name',
      'Garage Contact Mobile',
      'Estimated Loss (₹)',
      'Estimated Days',
      'Status',
      'Filed Date'
    ]

    const rows = claims.map(c => [
      c.id,
      `"${c.vehicleNumber || ''}"`,
      `"${c.vehicleCategory || ''}"`,
      `"${c.insuranceCompany || ''}"`,
      `"${c.contactPersonName || c.customerName || ''}"`,
      `"${c.contactPersonMobile || ''}"`,
      `"${c.email || ''}"`,
      c.accidentDate ? formatDateDMY(c.accidentDate) : '',
      `"${c.accidentTime || ''}"`,
      `"${(c.accidentLocation || '').replace(/"/g, '""')}"`,
      c.claimCoverageType || c.claimType || '',
      `"${c.claimNumber || ''}"`,
      `"${c.surveyorName || ''}"`,
      `"${c.surveyorMobile || ''}"`,
      `"${(c.garageNameAddress || '').replace(/"/g, '""')}"`,
      `"${c.garageContactName || ''}"`,
      `"${c.garageContactMobile || ''}"`,
      c.estimatedLoss || c.claimAmount || 0,
      c.estimatedTimeDays || '',
      c.status || '',
      c.filedDate ? formatDateDMY(c.filedDate) : ''
    ])

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `torque_claims_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const stats = {
    total: claims.length,
    pending: claims.filter(c => ['filed', 'pending', 'under_review'].includes(c.status)).length,
    approved: claims.filter(c => ['approved', 'surveyor_assigned'].includes(c.status)).length,
    settled: claims.filter(c => c.status === 'settled').length,
    rejected: claims.filter(c => c.status === 'rejected').length
  }

  return (
    <AdminLayout>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Claims Management</h1>
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2.5 py-0.5 rounded-full">
              Torque Motor Claims
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Track, intimate, survey, and settle customer vehicle accident & insurance claims.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchData}
            title="Refresh list"
            className="p-2.5 text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 shadow-sm transition-all"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>

          <button
            onClick={exportToCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50 shadow-sm transition-all"
          >
            <Download size={15} />
            Export CSV
          </button>

          <button
            onClick={() => setFormFor('new')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition-all"
          >
            <Plus size={16} />
            NEW CLAIM FORM
          </button>
        </div>
      </div>

      {/* Quick KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 mt-6">
        <StatCard label="Total Claims" count={stats.total} icon={FileText} color="blue" />
        <StatCard label="In Review / Pending" count={stats.pending} icon={Clock} color="amber" />
        <StatCard label="Approved / Active" count={stats.approved} icon={CheckCircle2} color="emerald" />
        <StatCard label="Settled & Paid" count={stats.settled} icon={DollarSign} color="indigo" />
        <StatCard label="Rejected" count={stats.rejected} icon={AlertCircle} color="rose" />
      </div>

      {/* Filter Toolbar */}
      <div className="mt-6 p-4 bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <input
            type="text"
            placeholder="Search vehicle, claim no, customer, garage..."
            className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Vehicle Category Filter */}
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Filter size={14} />
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Categories</option>
              {VEHICLE_CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* OD / TP Filter */}
          <select
            value={coverageFilter}
            onChange={e => setCoverageFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Coverage</option>
            <option value="OD">OD (Own Damage)</option>
            <option value="TP">TP (Third Party)</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="filed">Filed</option>
            <option value="under_review">Under Review</option>
            <option value="surveyor_assigned">Surveyor Assigned</option>
            <option value="approved">Approved</option>
            <option value="settled">Settled</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Claims Data Table */}
      <div className="mt-4 bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                <th className="px-4 py-3.5">Claim ID / No.</th>
                <th className="px-4 py-3.5">Vehicle Details</th>
                <th className="px-4 py-3.5">Customer Contact</th>
                <th className="px-4 py-3.5">Coverage</th>
                <th className="px-4 py-3.5">Insurer & Garage</th>
                <th className="px-4 py-3.5">Estimated Loss</th>
                <th className="px-4 py-3.5">Time</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-center">Details</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw size={24} className="animate-spin text-blue-500" />
                      <span>Loading claims data...</span>
                    </div>
                  </td>
                </tr>
              ) : claims.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <FileText size={32} className="text-gray-300" />
                      <p className="font-semibold text-gray-600">No claims found</p>
                      <p className="text-xs text-gray-400">Click &quot;NEW CLAIM FORM&quot; above to register your first motor claim.</p>
                    </div>
                  </td>
                </tr>
              ) : claims.map((c) => {
                const pending = pendingFields(c).length

                return (
                  <tr key={c.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-gray-900">
                        {c.claimNumber || `#${c.id.slice(0, 8).toUpperCase()}`}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        {c.filedDate ? formatDateDMY(c.filedDate) : 'Recently'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-bold text-blue-700 tracking-wide font-mono">
                        {c.vehicleNumber || '—'}
                      </div>
                      {c.vehicleCategory && (
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 mt-0.5">
                          {c.vehicleCategory}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-gray-900">
                        {c.contactPersonName || c.customerName || '—'}
                      </div>
                      <div className="text-[11px] text-gray-500 flex items-center gap-1">
                        <Phone size={11} className="text-gray-400" />
                        {c.contactPersonMobile || '—'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        (c.claimCoverageType || c.claimType) === 'OD'
                          ? 'bg-blue-100 text-blue-700 border border-blue-200'
                          : 'bg-purple-100 text-purple-700 border border-purple-200'
                      }`}>
                        {c.claimCoverageType || c.claimType || 'OD'}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-medium text-gray-800 truncate max-w-[140px]" title={c.insuranceCompany || ''}>
                        {c.insuranceCompany || '—'}
                      </div>
                      <div className="text-[10px] text-gray-500 truncate max-w-[140px]" title={c.garageNameAddress || ''}>
                        {c.garageNameAddress || '—'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 font-bold text-gray-900">
                      ₹{parseFloat(c.estimatedLoss || c.claimAmount || 0).toLocaleString('en-IN')}
                    </td>

                    <td className="px-4 py-3.5 text-gray-600 font-medium">
                      {c.estimatedTimeDays ? `${c.estimatedTimeDays} Days` : '—'}
                    </td>

                    <td className="px-4 py-3.5">
                      <select
                        value={c.status}
                        onChange={e => handleStatusChange(c.id, e.target.value)}
                        className={`text-[11px] font-bold uppercase rounded-lg px-2 py-1 outline-none border cursor-pointer ${
                          c.status === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          c.status === 'settled' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                          c.status === 'rejected' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                          c.status === 'surveyor_assigned' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                          'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        <option value="filed">Filed</option>
                        <option value="under_review">Under Review</option>
                        <option value="surveyor_assigned">Surveyor Assigned</option>
                        <option value="approved">Approved</option>
                        <option value="settled">Settled</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                        pending ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}>
                        {pending ? `${pending} pending` : 'Complete'}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedClaim(c)}
                          title="View claim details"
                          aria-label="View claim details"
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          onClick={() => setFormFor(c)}
                          title="Complete or edit claim"
                          aria-label="Complete or edit claim"
                          className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(c.id)}
                          title="Delete Claim"
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selectedClaim && (
        <ClaimDetails
          claim={selectedClaim}
          onClose={() => setSelectedClaim(null)}
          onEdit={() => { setFormFor(selectedClaim); setSelectedClaim(null) }}
        />
      )}

      {formFor && (
        <ClaimForm
          claim={formFor === 'new' ? undefined : formFor}
          defaultEmail={userEmail}
          onClose={() => setFormFor(null)}
          onSaved={(saved) => {
            // Show the saved claim so what is still pending is clear
            setSelectedClaim(formFor === 'new' ? saved : { ...formFor, ...saved })
            setFormFor(null)
            fetchData()
          }}
        />
      )}
    </AdminLayout>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Subcomponents & Helpers
// ─────────────────────────────────────────────────────────────────────────────

function StatCard({ label, count, icon: Icon, color }: any) {
  const colors: any = {
    blue: 'bg-blue-50 text-blue-600 border-blue-200',
    amber: 'bg-amber-50 text-amber-600 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    rose: 'bg-rose-50 text-rose-600 border-rose-200'
  }

  return (
    <div className="p-4 bg-white rounded-2xl border border-gray-200 shadow-sm flex items-center justify-between">
      <div>
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-black text-gray-900 mt-1">{count}</p>
      </div>
      <div className={`p-3 rounded-xl border ${colors[color] || colors.blue}`}>
        <Icon size={20} />
      </div>
    </div>
  )
}
