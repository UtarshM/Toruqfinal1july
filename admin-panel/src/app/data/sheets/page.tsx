"use client"

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import {
  FileSpreadsheet, Download, Eye, Search, AlertCircle, RefreshCw, X,
  CheckCircle, FileText, ArrowRight, ChevronLeft, ChevronRight,
  Calendar, Clock, User, Filter, ArrowUpDown, ChevronDown, Sparkles,
  Phone, Car, MapPin, Tag, Check, CalendarDays, Lock, Users, UserCheck,
  Trash2, CheckSquare, Square, Sliders, AlertTriangle
} from 'lucide-react'
import { fetchApi } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { formatDateDMY, formatDateTimeDMY, getISTDateString, toISTDateInput, getISTDateParts } from '@/lib/date-format'

interface SpreadsheetFile {
  fileName: string
  batchName: string
  sizeBytes: number
  importedAt?: string
  updatedAt: string
  dayOfWeek?: string
  dateOnly?: string
  totalRows: number
  agentCount: number
  headers: string[]
  downloadUrl: string
}

interface MatchingLead {
  id: string
  clientName: string
  clientPhone: string | null
  vehicleNo: string | null
  city: string | null
  status: string
  importName: string | null
  existingAgent: string | null
  createdAt: string
  expiryDate: string | null
}

interface SheetPreviewData {
  fileName: string
  downloadUrl: string
  headers: string[]
  rows: any[][]
  leadIds?: string[]
  isAgentRows?: boolean[]
  agentColIdx: number
  agentRowsCount: number
  totalRows?: number
  totalPages?: number
  page?: number
  limit?: number
}

const DAYS_OF_WEEK = ['All Days', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const DATE_PRESETS = [
  { label: 'All Time', value: 'all' },
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'This Week', value: 'this_week' },
  { label: 'This Month', value: 'this_month' },
  { label: 'Custom Range', value: 'custom' },
]

export default function ImportedSheetsPage() {
  const { user, isLoading: authLoading, permissions } = useAuth()
  const roleName = (typeof user?.role === 'string' ? user.role : user?.role?.name || '').toUpperCase()
  const isAdmin = roleName.includes('ADMIN') || roleName.includes('SUPER') || permissions.includes('leads.import')

  const [files, setFiles] = useState<SpreadsheetFile[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  // Search & Filter States
  const [sheetSearch, setSheetSearch] = useState('')
  const [leadSearch, setLeadSearch] = useState('')
  const [matchingLeads, setMatchingLeads] = useState<MatchingLead[]>([])
  const [matchingBatchNames, setMatchingBatchNames] = useState<string[]>([])
  const [leadSearchLoading, setLeadSearchLoading] = useState(false)
  
  // Date & Day Filters
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom'>('all')
  const [customStartDate, setCustomStartDate] = useState('')
  const [customEndDate, setCustomEndDate] = useState('')
  const [specificDate, setSpecificDate] = useState('')
  const [selectedDayOfWeek, setSelectedDayOfWeek] = useState('All Days')
  
  // Additional Filters
  const [agentFilter, setAgentFilter] = useState<'all' | 'has_agent' | 'no_agent'>('all')
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'rows_desc' | 'rows_asc' | 'name_asc'>('newest')
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)

  // Page level tabs state
  const [activePageTab, setActivePageTab] = useState<'files' | 'renewals'>('files')

  // Preview modal state
  const [selectedFile, setSelectedFile] = useState<SpreadsheetFile | null>(null)
  const [previewData, setPreviewData] = useState<SheetPreviewData | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const previewAbortRef = useRef<AbortController | null>(null)
  const [previewSearch, setPreviewSearch] = useState('')
  const [previewAgentFilter, setPreviewAgentFilter] = useState<'all' | 'agent' | 'direct'>('all')
  const [previewSortCol, setPreviewSortCol] = useState<number | null>(null)
  const [previewSortOrder, setPreviewSortOrder] = useState<'asc' | 'desc'>('asc')
  const [currentPage, setCurrentPage] = useState(1)
  const [rowsPerPage, setRowsPerPage] = useState<number | 'all'>(50)
  const [selectedPreviewIndices, setSelectedPreviewIndices] = useState<Set<number>>(new Set())

  // Monthly Assignment States
  const [expiryMonthFilter, setExpiryMonthFilter] = useState<number>(0) // 0 = All, 1-12 = month
  const [expiryYearFilter, setExpiryYearFilter] = useState<number>(0) // 0 = All Years
  const [expiryDateTypeFilter, setExpiryDateTypeFilter] = useState<'all' | 'insurance' | 'fitness' | 'permit'>('all')
  const [maxLeadsPerExec, setMaxLeadsPerExec] = useState<number | 'all'>('all') // Master admin decides quota per assignment (default 'all')
  const [previewCityFilter, setPreviewCityFilter] = useState<string>('all') // Default to all leads
  const [showAssignPanel, setShowAssignPanel] = useState(false)
  const [availableExecs, setAvailableExecs] = useState<any[]>([])
  const [selectedExecIds, setSelectedExecIds] = useState<string[]>([])
  const [execsLoading, setExecsLoading] = useState(false)
  const [execDropdownOpen, setExecDropdownOpen] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [assignResult, setAssignResult] = useState<any>(null)

  // Multi-Selection & Deletion States
  const [selectedFileNames, setSelectedFileNames] = useState<string[]>([])
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [filesToDelete, setFilesToDelete] = useState<string[]>([])
  const [deleteAssociatedLeads, setDeleteAssociatedLeads] = useState(true)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState('')

  // Dedicated Lead Purge Modal States
  const [purgeModalOpen, setPurgeModalOpen] = useState(false)
  const [purgeBatchName, setPurgeBatchName] = useState('')
  const [purgeHours, setPurgeHours] = useState('24')
  const [purgeIncludeNull, setPurgeIncludeNull] = useState(true)
  const [purgeAllLeads, setPurgeAllLeads] = useState(false)
  const [purgeConfirmText, setPurgeConfirmText] = useState('')
  const [purgePreviewCount, setPurgePreviewCount] = useState<number | null>(null)
  const [purgePreviewLoading, setPurgePreviewLoading] = useState(false)
  const [purgeIsExecuting, setPurgeIsExecuting] = useState(false)
  const [purgeStatusMessage, setPurgeStatusMessage] = useState('')
  const [purgeSampleLeads, setPurgeSampleLeads] = useState<any[]>([])

  const formatDateTime = (dateStr: string | Date | undefined) => {
    if (!dateStr) return '—'
    return formatDateTimeDMY(dateStr, 'Recent')
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  }

  // Fetch all spreadsheet files
  const fetchFiles = async (sync = false) => {
    setLoading(true)
    setErrorMessage('')
    try {
      const url = sync ? '/api/v1/import/sheets?sync=true' : '/api/v1/import/sheets'
      const data = await fetchApi(url)
      setFiles(data?.files || [])
    } catch (err: any) {
      console.error('Failed to fetch spreadsheet files:', err)
      setErrorMessage(err.message || 'Failed to load spreadsheet files.')
    } finally {
      setLoading(false)
    }
  }

  // Perform backend lead search
  const performLeadSearch = useCallback(async (query: string) => {
    if (!query.trim()) {
      setMatchingLeads([])
      setMatchingBatchNames([])
      return
    }
    setLeadSearchLoading(true)
    try {
      const res = await fetchApi(`/api/v1/import/sheets?leadSearch=${encodeURIComponent(query.trim())}`)
      setMatchingLeads(res?.matchingLeads || [])
      setMatchingBatchNames(res?.matchingBatchNames || [])
    } catch (err) {
      console.error('Failed to search leads across sheets:', err)
    } finally {
      setLeadSearchLoading(false)
    }
  }, [])

  // Debounce lead search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (leadSearch.trim().length >= 2) {
        performLeadSearch(leadSearch)
      } else {
        setMatchingLeads([])
        setMatchingBatchNames([])
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [leadSearch, performLeadSearch])

  // Initial load
  useEffect(() => {
    fetchFiles()
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const initialSearch = params.get('search') || params.get('batch') || ''
      const initialLead = params.get('lead') || ''
      if (initialSearch) {
        setSheetSearch(initialSearch.replace(/^#/, ''))
      }
      if (initialLead) {
        setLeadSearch(initialLead)
      }
    }
  }, [])

  const handleClosePreview = useCallback(() => {
    if (previewAbortRef.current) {
      try { previewAbortRef.current.abort() } catch {}
      previewAbortRef.current = null
    }
    setSelectedFile(null)
    setPreviewData(null)
    setPreviewLoading(false)
    setPreviewError('')
  }, [])

  // Load renewals master file automatically when switching to renewals tab
  useEffect(() => {
    if (activePageTab === 'renewals') {
      const renewalsFile = files.find(f => f.fileName === 'import_renewals.xlsx')
      if (renewalsFile && !previewData && !previewLoading) {
        handleOpenPreview(renewalsFile)
      }
    } else if (activePageTab === 'files') {
      if (selectedFile?.fileName === 'import_renewals.xlsx') {
        handleClosePreview()
      }
    }
  }, [activePageTab, files])

  const handleOpenPreview = async (file: SpreadsheetFile, initialRowSearch?: string) => {
    if (!file) return

    if (previewAbortRef.current) {
      try { previewAbortRef.current.abort() } catch {}
      previewAbortRef.current = null
    }

    const controller = new AbortController()
    previewAbortRef.current = controller

    // Auto-abort timeout after 15 seconds so UI never hangs indefinitely
    const timeoutId = setTimeout(() => {
      try { controller.abort() } catch {}
    }, 15000)

    setPreviewLoading(true)
    setPreviewError('')
    setSelectedFile(file)
    setPreviewSearch(initialRowSearch || '')
    setPreviewAgentFilter('all')
    setPreviewCityFilter('all')
    setMaxLeadsPerExec('all')
    setPreviewSortCol(null)
    setCurrentPage(1)
    setSelectedPreviewIndices(new Set())
    setAssignResult(null)
    setExpiryMonthFilter(0)
    setExpiryYearFilter(0)

    // Fetch available executives immediately for assignment
    fetchAvailableExecs(expiryMonthFilter, expiryYearFilter)

    try {
      const batchQuery = file.batchName ? `&batch=${encodeURIComponent(file.batchName)}` : ''
      // For specific batches load all, for huge master file load initial 500
      const isMaster = file.fileName === 'import_leads.xlsx' || file.batchName === 'Imported Leads (Master)' || (file.totalRows && file.totalRows > 10000)
      const limitParam = isMaster ? '&limit=500' : '&limit=all'
      const res = await fetchApi(
        `/api/v1/import/sheets/${encodeURIComponent(file.fileName)}?${limitParam.slice(1)}${batchQuery}`,
        { signal: controller.signal },
        1
      )
      setPreviewData(res)
    } catch (err: any) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        setPreviewError('Preview request timed out or was cancelled. Please click Retry.')
      } else {
        setPreviewError(err.message || 'Failed to load spreadsheet preview.')
      }
    } finally {
      clearTimeout(timeoutId)
      setPreviewLoading(false)
    }
  }

  // Fetch available executives for assignment
  const fetchAvailableExecs = async (month: number, year: number) => {
    setExecsLoading(true)
    try {
      const res = await fetchApi(`/api/v1/leads/available-executives?month=${month}&year=${year}`)
      setAvailableExecs(res?.executives || [])
      // Auto-select available ones (not on extended leave)
      const available = (res?.executives || []).filter((e: any) => !e.isOnExtendedLeave)
      setSelectedExecIds(available.map((e: any) => e.id))
    } catch (err) {
      console.error('Failed to fetch executives:', err)
    } finally {
      setExecsLoading(false)
    }
  }

  const reloadPreview = async (month: number, year: number, city: string, forceAll: boolean = false) => {
    if (!selectedFile) return
    setPreviewLoading(true)
    setPreviewError('')
    try {
      const batchQuery = selectedFile.batchName ? `&batch=${encodeURIComponent(selectedFile.batchName)}` : ''
      const monthQuery = month > 0 ? `&month=${month}` : ''
      const yearQuery = year > 0 ? `&year=${year}` : ''
      const cityQuery = city !== 'all' ? `&city=${encodeURIComponent(city)}` : ''
      // When 'all' is requested, query with limit=all so full rows are retrieved
      const requestedLimit = (forceAll || rowsPerPage === 'all') ? 'all' : `${Math.max(100, Number(rowsPerPage) || 100)}`
      const limitQuery = `&limit=${requestedLimit}`
      const res = await fetchApi(
        `/api/v1/import/sheets/${encodeURIComponent(selectedFile.fileName)}?${limitQuery.slice(1)}${batchQuery}${monthQuery}${yearQuery}${cityQuery}`
      )
      setPreviewData(res)
    } catch (err: any) {
      console.error('Failed to reload sheet preview:', err)
    } finally {
      setPreviewLoading(false)
    }
  }

  // Handle month filter change in preview
  const handleExpiryMonthChange = (month: number) => {
    setExpiryMonthFilter(month)
    setCurrentPage(1)
    setAssignResult(null)
    setSelectedPreviewIndices(new Set())
    fetchAvailableExecs(month, expiryYearFilter)
    reloadPreview(month, expiryYearFilter, previewCityFilter)
  }

  // Handle year filter change in preview
  const handleExpiryYearChange = (year: number) => {
    setExpiryYearFilter(year)
    setCurrentPage(1)
    setAssignResult(null)
    setSelectedPreviewIndices(new Set())
    fetchAvailableExecs(expiryMonthFilter, year)
    reloadPreview(expiryMonthFilter, year, previewCityFilter)
  }

  // Assign leads for the selected month or specifically selected rows
  const handleAssignLeads = async () => {
    if (selectedExecIds.length === 0) return
    setAssigning(true)
    setAssignResult(null)
    try {
      let targetLeadIds: string[] | undefined = undefined
      if (selectedPreviewIndices.size > 0 && previewData?.leadIds && previewData?.rows) {
        targetLeadIds = filteredPreviewRows
          .filter((_, idx) => selectedPreviewIndices.has(idx))
          .map(row => {
            const origIdx = previewData.rows.indexOf(row)
            return origIdx !== -1 ? previewData.leadIds?.[origIdx] : undefined
          })
          .filter(Boolean) as string[]
      }

      const res = await fetchApi('/api/v1/leads/assign-monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          importName: selectedFile?.batchName === 'Imported Leads (Master)' ? null : selectedFile?.batchName || null,
          month: expiryMonthFilter,
          year: expiryYearFilter,
          salesExecutiveIds: selectedExecIds,
          leadIds: targetLeadIds,
          maxPerExecutive: maxLeadsPerExec === 'all' ? null : Number(maxLeadsPerExec),
          city: previewCityFilter !== 'all' ? previewCityFilter : null
        })
      })
      setAssignResult(res)

      // Refresh preview to show updated assignees across all leads
      if (selectedFile) {
        await reloadPreview(expiryMonthFilter, expiryYearFilter, previewCityFilter, true)
        setSelectedPreviewIndices(new Set())
      }
    } catch (err: any) {
      setAssignResult({ error: err.message || 'Allotment failed' })
    } finally {
      setAssigning(false)
    }
  }

  const MONTH_NAMES = ['All Months', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December']

  // Multi-Selection Handlers
  const toggleSelectFile = (fileName: string) => {
    setSelectedFileNames(prev =>
      prev.includes(fileName) ? prev.filter(f => f !== fileName) : [...prev, fileName]
    )
  }

  const selectAllFiles = () => {
    const selectable = filteredFiles.map(f => f.fileName)
    setSelectedFileNames(selectable)
  }

  const clearSelectedFiles = () => {
    setSelectedFileNames([])
  }

  const promptDeleteFiles = (fileNames: string[]) => {
    if (fileNames.length === 0) return
    setFilesToDelete(fileNames)
    setDeleteAssociatedLeads(true)
    setDeleteModalOpen(true)
  }

  const confirmDeleteFiles = async () => {
    if (filesToDelete.length === 0) return
    setIsDeleting(true)
    try {
      const res = await fetchApi('/api/v1/import/sheets/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileNames: filesToDelete,
          deleteLeads: deleteAssociatedLeads
        })
      })

      // Instantly update local state
      setFiles(prev => prev.filter(f => !filesToDelete.includes(f.fileName)))
      setSelectedFileNames(prev => prev.filter(f => !filesToDelete.includes(f)))
      setDeleteModalOpen(false)
      setFilesToDelete([])
      setDeleteSuccessMessage(res?.message || 'Spreadsheet(s) deleted successfully.')
      setTimeout(() => setDeleteSuccessMessage(''), 5000)
      fetchFiles(false)
    } catch (err: any) {
      alert(err.message || 'Failed to delete spreadsheets')
    } finally {
      setIsDeleting(false)
    }
  }

  // Purge handlers
  const handlePreviewPurge = async () => {
    setPurgePreviewLoading(true)
    setPurgeStatusMessage('')
    try {
      const params = new URLSearchParams()
      if (purgeAllLeads) {
        params.append('all', 'true')
      } else {
        if (purgeBatchName.trim()) params.append('importName', purgeBatchName.trim())
        if (purgeHours && Number(purgeHours) > 0) params.append('hours', purgeHours)
        if (purgeIncludeNull) params.append('includeNullImport', 'true')
      }

      const res = await fetchApi(`/api/v1/leads/purge?${params.toString()}`)
      setPurgePreviewCount(res?.matchingCount ?? 0)
      setPurgeSampleLeads(res?.sample ?? [])
    } catch (err: any) {
      setPurgeStatusMessage(err?.message || 'Failed to preview purge criteria')
    } finally {
      setPurgePreviewLoading(false)
    }
  }

  const handleExecutePurge = async () => {
    if (purgePreviewCount === 0) return
    if (purgeAllLeads && purgeConfirmText.trim().toUpperCase() !== 'DELETE ALL') {
      alert('Please type "DELETE ALL" to confirm purging all leads in the system.')
      return
    }
    setPurgeIsExecuting(true)
    setPurgeStatusMessage('')
    try {
      const res = await fetchApi('/api/v1/leads/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purgeAll: purgeAllLeads,
          importName: !purgeAllLeads ? (purgeBatchName.trim() || undefined) : undefined,
          hours: !purgeAllLeads && purgeHours ? Number(purgeHours) : undefined,
          includeNullImport: purgeIncludeNull
        })
      })

      setPurgeStatusMessage(res?.message || 'Leads successfully purged!')
      setPurgePreviewCount(0)
      setPurgeSampleLeads([])
      setPurgeConfirmText('')
      setTimeout(() => {
        fetchFiles(false)
      }, 1500)
    } catch (err: any) {
      setPurgeStatusMessage(err?.message || 'Purge execution failed')
    } finally {
      setPurgeIsExecuting(false)
    }
  }

  // Reset all filters
  const handleResetFilters = () => {
    setSheetSearch('')
    setLeadSearch('')
    setMatchingLeads([])
    setMatchingBatchNames([])
    setDatePreset('all')
    setCustomStartDate('')
    setCustomEndDate('')
    setSpecificDate('')
    setSelectedDayOfWeek('All Days')
    setAgentFilter('all')
    setSortBy('newest')
  }

  // Active filters count
  const activeFiltersCount = useMemo(() => {
    let count = 0
    if (sheetSearch.trim()) count++
    if (leadSearch.trim()) count++
    if (datePreset !== 'all') count++
    if (specificDate) count++
    if (selectedDayOfWeek !== 'All Days') count++
    if (agentFilter !== 'all') count++
    return count
  }, [sheetSearch, leadSearch, datePreset, specificDate, selectedDayOfWeek, agentFilter])

  // Only lead spreadsheets (excludes internal Master Renewals file)
  const importedFiles = useMemo(() => {
    return files.filter(f => f.fileName !== 'import_renewals.xlsx')
  }, [files])

  // Main file filtering logic
  const filteredFiles = useMemo(() => {
    const todayStr = getISTDateString(0)
    const yesterdayStr = getISTDateString(-1)
    
    const today = new Date()
    const sevenDaysAgo = new Date(today)
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
    
    const currentYear = today.getFullYear()
    const currentMonth = today.getMonth()

    return importedFiles.filter(f => {
      const fileDate = f.importedAt ? new Date(f.importedAt) : null
      const dateOnly = f.dateOnly || (fileDate && !isNaN(fileDate.getTime()) ? toISTDateInput(fileDate) : '')
      const fileDay = f.dayOfWeek || (fileDate && !isNaN(fileDate.getTime()) ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][fileDate.getDay()] : '')

      // 1. Sheet / Batch / File name search
      if (sheetSearch.trim()) {
        const term = sheetSearch.toLowerCase().trim()
        const cleanTerm = term.replace(/[^a-z0-9]/g, '')
        const fileName = (f.fileName || '').toLowerCase()
        const batchName = (f.batchName || '').toLowerCase()
        const cleanFile = fileName.replace(/[^a-z0-9]/g, '')
        const cleanBatch = batchName.replace(/[^a-z0-9]/g, '')
        
        const match = fileName.includes(term) || batchName.includes(term) || cleanFile.includes(cleanTerm) || cleanBatch.includes(cleanTerm)
        if (!match) return false
      }

      // 2. Lead search filtering across sheets
      if (leadSearch.trim() && matchingBatchNames.length > 0) {
        const cleanBatch = f.batchName.toLowerCase().replace(/[^a-z0-9]/g, '')
        const cleanFile = f.fileName.toLowerCase().replace(/[^a-z0-9]/g, '')
        const matchesLeadBatch = matchingBatchNames.some(bn => {
          if (!bn) return false
          const cleanBn = bn.toLowerCase().replace(/[^a-z0-9]/g, '')
          return cleanBatch.includes(cleanBn) || cleanFile.includes(cleanBn) || bn === 'all_leads'
        })
        if (!matchesLeadBatch) return false
      }

      // 3. Date Preset filtering
      if (datePreset === 'today') {
        if (dateOnly !== todayStr) return false
      } else if (datePreset === 'yesterday') {
        if (dateOnly !== yesterdayStr) return false
      } else if (datePreset === 'this_week') {
        if (!fileDate || fileDate < sevenDaysAgo) return false
      } else if (datePreset === 'this_month') {
        if (!fileDate || fileDate.getFullYear() !== currentYear || fileDate.getMonth() !== currentMonth) return false
      } else if (datePreset === 'custom') {
        if (customStartDate && dateOnly < customStartDate) return false
        if (customEndDate && dateOnly > customEndDate) return false
      }

      // 4. Specific Date picker filter
      if (specificDate && dateOnly !== specificDate) {
        return false
      }

      // 5. Day of Week filter
      if (selectedDayOfWeek !== 'All Days') {
        if (fileDay.toLowerCase() !== selectedDayOfWeek.toLowerCase()) return false
      }

      // 6. Agent leads filter
      if (agentFilter === 'has_agent' && f.agentCount === 0) return false
      if (agentFilter === 'no_agent' && f.agentCount > 0) return false

      return true
    }).sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.importedAt || 0).getTime() - new Date(a.importedAt || 0).getTime()
      } else if (sortBy === 'oldest') {
        return new Date(a.importedAt || 0).getTime() - new Date(b.importedAt || 0).getTime()
      } else if (sortBy === 'rows_desc') {
        return b.totalRows - a.totalRows
      } else if (sortBy === 'rows_asc') {
        return a.totalRows - b.totalRows
      } else if (sortBy === 'name_asc') {
        return a.batchName.localeCompare(b.batchName)
      }
      return 0
    })
  }, [files, sheetSearch, leadSearch, matchingBatchNames, datePreset, customStartDate, customEndDate, specificDate, selectedDayOfWeek, agentFilter, sortBy])

  // Filter preview rows
  const filteredPreviewRows = useMemo(() => {
    if (!previewData?.rows) return []
    let rows = previewData.rows

    // Filter by expiry month and year if selected (Insurance / Fitness / Permit / All)
    if (previewData.headers && (expiryMonthFilter > 0 || (expiryYearFilter && expiryYearFilter > 0))) {
      let targetColIndices: number[] = []
      previewData.headers.forEach((h, idx) => {
        const hLower = h.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (expiryDateTypeFilter === 'insurance') {
          if (hLower.includes('insurance') || hLower.includes('policy') || (hLower.includes('expiry') && !hLower.includes('fitness') && !hLower.includes('permit'))) {
            targetColIndices.push(idx)
          }
        } else if (expiryDateTypeFilter === 'fitness') {
          if (hLower.includes('fitness') || hLower.includes('fitvalid') || hLower.includes('fitexp')) {
            targetColIndices.push(idx)
          }
        } else if (expiryDateTypeFilter === 'permit') {
          if (hLower.includes('permit') || hLower.includes('prmtexp') || hLower.includes('prmtvalid')) {
            targetColIndices.push(idx)
          }
        } else {
          // 'all' / auto-detect: any expiry, validity, due date, fitness, permit, policy end
          if (hLower.includes('expiry') || hLower.includes('validity') || hLower.includes('duedate') || hLower.includes('policyend') || hLower.includes('fitness') || hLower.includes('permit')) {
            targetColIndices.push(idx)
          }
        }
      })

      // If specific column not found, fallback to any expiry/validity column
      if (targetColIndices.length === 0) {
        const fallbackIdx = previewData.headers.findIndex(h => {
          const hLower = h.toLowerCase().replace(/[^a-z0-9]/g, '')
          return hLower.includes('expiry') || hLower.includes('validity') || hLower.includes('duedate') || hLower.includes('policyend')
        })
        if (fallbackIdx !== -1) targetColIndices.push(fallbackIdx)
      }

      if (targetColIndices.length > 0) {
        rows = rows.filter(row => {
          return targetColIndices.some(colIdx => {
            const cellVal = String(row[colIdx] || '').trim()
            if (!cellVal || cellVal === '—' || cellVal === 'NA' || cellVal.toLowerCase() === 'null') return false
            
            // Strictly evaluate date parts in Asia/Kolkata (IST) timezone only
            const parts = getISTDateParts(cellVal)
            if (!parts) return false

            const matchYear = expiryYearFilter > 0 ? parts.year === expiryYearFilter : true
            const matchMonth = expiryMonthFilter > 0 ? parts.month === expiryMonthFilter : true

            return matchYear && matchMonth
          })
        })
      }
    }

    // Filter by city / branch (Morbi Branch)
    if (previewCityFilter !== 'all' && previewData.headers) {
      const isMorbiFile = Boolean(
        selectedFile && (
          (selectedFile.batchName || selectedFile.fileName || '').toLowerCase().includes('morbi') ||
          (previewData.rows && previewData.rows.some(r => String(r[7] || '').toLowerCase().includes('morbi')))
        )
      )
      if (!isMorbiFile) {
        const cityFilterLower = previewCityFilter.toLowerCase().trim()
        const cityColIdx = previewData.headers.findIndex(h => {
          const norm = h.toLowerCase().replace(/[^a-z0-9]/g, '')
          return norm.includes('city') || norm.includes('branch') || norm.includes('location') || norm.includes('address')
        })
        if (cityColIdx !== -1) {
          rows = rows.filter(row => String(row[cityColIdx] || '').toLowerCase().includes(cityFilterLower))
        } else {
          rows = rows.filter(row => row.some(cell => String(cell || '').toLowerCase().includes(cityFilterLower)))
        }
      }
    }

    // Filter by agent tag
    if (previewAgentFilter !== 'all') {
      rows = rows.filter(row => {
        const origIdx = previewData.rows.indexOf(row)
        const isAgent = Boolean(
          (previewData.isAgentRows && origIdx !== -1 && previewData.isAgentRows[origIdx]) ||
          (previewData.agentColIdx !== -1 && String(row[previewData.agentColIdx] || '').toLowerCase().trim() === 'agent') ||
          String(row[1] || '').includes('[Agent]')
        )
        return previewAgentFilter === 'agent' ? isAgent : !isAgent
      })
    }

    // Filter by preview search term
    if (previewSearch.trim()) {
      const term = previewSearch.toLowerCase().trim()
      rows = rows.filter(row =>
        row.some(cell => String(cell || '').toLowerCase().includes(term))
      )
    }

    // Sort preview rows if sort column selected
    if (previewSortCol !== null) {
      rows = [...rows].sort((a, b) => {
        const valA = String(a[previewSortCol] || '').toLowerCase()
        const valB = String(b[previewSortCol] || '').toLowerCase()
        if (valA < valB) return previewSortOrder === 'asc' ? -1 : 1
        if (valA > valB) return previewSortOrder === 'asc' ? 1 : -1
        return 0
      })
    } else if (previewData.headers) {
      // Default: Sort by expiry date ascending (nearest insurance expiry first)
      const expiryColIdx = previewData.headers.findIndex(h => {
        const hLower = h.toLowerCase().replace(/[^a-z0-9]/g, '')
        return hLower.includes('expiry') || hLower.includes('validity') || hLower.includes('duedate')
      })
      if (expiryColIdx !== -1) {
        rows = [...rows].sort((a, b) => {
          const parseD = (v: any) => {
            const parts = getISTDateParts(v)
            if (!parts) return 0
            return parts.year * 10000 + parts.month * 100 + parts.day
          }
          return parseD(a[expiryColIdx]) - parseD(b[expiryColIdx])
        })
      }
    }

    return rows
  }, [previewData, previewSearch, previewAgentFilter, previewSortCol, previewSortOrder, expiryMonthFilter, expiryYearFilter, expiryDateTypeFilter, previewCityFilter])

  // Pagination for preview modal
  const totalFilteredRows = filteredPreviewRows.length
  const totalPages = rowsPerPage === 'all' ? 1 : Math.ceil(totalFilteredRows / (rowsPerPage as number)) || 1
  const paginatedRows = useMemo(() => {
    if (rowsPerPage === 'all') return filteredPreviewRows
    const limit = rowsPerPage as number
    const start = (currentPage - 1) * limit
    return filteredPreviewRows.slice(start, start + limit)
  }, [filteredPreviewRows, currentPage, rowsPerPage])

  const startRowIdx = rowsPerPage === 'all' ? 1 : (currentPage - 1) * (rowsPerPage as number) + 1
  const endRowIdx = rowsPerPage === 'all' ? totalFilteredRows : Math.min(currentPage * (rowsPerPage as number), totalFilteredRows)

  const handleSortColumn = (colIdx: number) => {
    if (previewSortCol === colIdx) {
      setPreviewSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setPreviewSortCol(colIdx)
      setPreviewSortOrder('asc')
    }
  }

  if (!authLoading && user && !isAdmin) {
    return (
      <AdminLayout>
        <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-8 bg-white rounded-3xl border border-slate-100 shadow-sm">
          <div className="w-16 h-16 bg-rose-50 border border-rose-100 rounded-2xl flex items-center justify-center text-rose-600 mb-4 shadow-sm">
            <Lock size={32} />
          </div>
          <h2 className="text-xl font-black text-slate-800 mb-2">Access Restricted</h2>
          <p className="text-sm text-slate-500 max-w-md mb-6">
            The Spreadsheet repository is strictly confidential and accessible only to Super Admins and Admins.
          </p>
          <a
            href="/leads"
            className="px-5 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-black transition-all shadow-md"
          >
            Back to Leads
          </a>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase tracking-wider rounded-lg border border-emerald-200">
                Excel & CSV Central
              </span>
              <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-black uppercase tracking-wider rounded-lg border border-blue-200">
                Multi-Filter Search
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Imported Spreadsheets
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
              Search by date, day of week, lead name, or sheet batch name. Preview live records instantly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                setPurgeModalOpen(true)
                setPurgeStatusMessage('')
                setPurgePreviewCount(null)
              }}
              title="Purge leads by batch or recent imports"
              className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-2xl border border-rose-200 transition-all flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Trash2 size={14} className="text-rose-600" />
              <span>Purge Leads</span>
            </button>
            <button
              onClick={() => fetchFiles(true)}
              disabled={loading}
              title="Resync sheets from live database"
              className="px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-2xl border border-slate-200 transition-all flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-blue-600' : ''} />
              <span>Sync & Refresh</span>
            </button>
            <a
              href="/data/import"
              className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet size={15} />
              <span>Import New Sheet</span>
            </a>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-100 gap-1.5 pb-0.5 mb-6">
          <button
            onClick={() => setActivePageTab('files')}
            className={`px-4 py-2 text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              activePageTab === 'files'
                ? 'border-b-2 border-slate-900 text-slate-900 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            📂 Imported Spreadsheets ({importedFiles.length})
          </button>
          <button
            onClick={() => setActivePageTab('renewals')}
            className={`px-4 py-2 text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              activePageTab === 'renewals'
                ? 'border-b-2 border-slate-900 text-slate-900 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            🔄 Renewals Master ({files.find(f => f.fileName === 'import_renewals.xlsx')?.totalRows || 0})
          </button>
        </div>

        {activePageTab === 'files' && (
          <>
            {/* Quick summary cards (Clickable) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Card 1: Total Spreadsheets -> Click to Reset & Show All Sheets */}
          <button
            onClick={() => handleResetFilters()}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
              activeFiltersCount === 0 && agentFilter === 'all'
                ? 'bg-white border-blue-300 shadow-md ring-2 ring-blue-500/20'
                : 'bg-white border-slate-100 hover:border-blue-200 hover:shadow-md hover:bg-blue-50/20'
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 group-hover:text-blue-600 transition-colors">
                  Total Spreadsheets
                </p>
              </div>
              <h2 className="text-xl font-black text-slate-900 mt-1">{importedFiles.length}</h2>
              <p className="text-[10px] font-semibold text-slate-400 mt-0.5">
                {activeFiltersCount > 0 ? `${filteredFiles.length} matching` : `${importedFiles.length} files stored`}
              </p>
            </div>
            <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm shrink-0">
              <FileText size={20} />
            </div>
          </button>

          {/* Card 2: Renewals Master Sheet */}
          <button
            onClick={() => {
              setActivePageTab('renewals')
            }}
            className="p-4 rounded-2xl border border-slate-100 bg-white hover:border-indigo-200 hover:shadow-md hover:bg-indigo-50/20 text-left transition-all cursor-pointer flex items-center justify-between group"
          >
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 group-hover:text-indigo-600 transition-colors">
                  Renewals Master
                </p>
              </div>
              <h2 className="text-xl font-black text-slate-900 mt-1">
                {files.find(f => f.fileName === 'import_renewals.xlsx')?.totalRows || 0}
              </h2>
              <p className="text-[10px] font-semibold text-indigo-600 mt-0.5 font-bold">
                Click to view renewals master
              </p>
            </div>
            <div className="h-10 w-10 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm shrink-0">
              <RefreshCw size={20} />
            </div>
          </button>

          {/* Card 3: Tagged Agent Leads -> Click to Filter / Toggle Agent Tagged Sheets */}
          <button
            onClick={() => {
              setAgentFilter(prev => prev === 'has_agent' ? 'all' : 'has_agent')
            }}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
              agentFilter === 'has_agent'
                ? 'bg-amber-50/60 border-amber-300 shadow-md ring-2 ring-amber-500/30'
                : 'bg-white border-slate-100 hover:border-amber-200 hover:shadow-md hover:bg-amber-50/20'
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 group-hover:text-amber-600 transition-colors">
                  Agent Leads
                </p>
              </div>
              <h2 className="text-xl font-black text-slate-900 mt-1">
                {importedFiles.reduce((acc, f) => acc + f.agentCount, 0)}
              </h2>
              <p className="text-[10px] font-semibold text-slate-400 mt-0.5">
                {agentFilter === 'has_agent' ? 'Active filter (ON)' : 'Click to filter'}
              </p>
            </div>
            <div className="h-10 w-10 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-all shadow-sm shrink-0">
              <AlertCircle size={20} />
            </div>
          </button>
        </div>

        {/* COMPREHENSIVE FILTER & SEARCH BAR */}
        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm space-y-4">
          
          {/* Row 1: Dual Search Boxes (Sheet Name + Lead Name) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Sheet / Batch Name Search */}
            <div className="md:col-span-5 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by Sheet Name / Batch Name..."
                className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold pl-10 pr-9 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all placeholder:text-slate-400"
                value={sheetSearch}
                onChange={e => setSheetSearch(e.target.value)}
              />
              {sheetSearch && (
                <button
                  onClick={() => setSheetSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Lead Name / Phone / Vehicle Search Across All Sheets */}
            <div className="md:col-span-5 relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-500" size={16} />
              <input
                type="text"
                placeholder="Search Lead Name, Phone, or Vehicle No across sheets..."
                className="w-full bg-blue-50/40 border border-blue-200/80 text-slate-800 text-xs font-semibold pl-10 pr-9 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all placeholder:text-slate-400"
                value={leadSearch}
                onChange={e => setLeadSearch(e.target.value)}
              />
              {leadSearchLoading ? (
                <RefreshCw size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-blue-500" />
              ) : leadSearch ? (
                <button
                  onClick={() => {
                    setLeadSearch('')
                    setMatchingLeads([])
                    setMatchingBatchNames([])
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>

            {/* Dropdown Jump Selector */}
            <div className="md:col-span-2">
              <select
                value={selectedFile?.fileName || ''}
                onChange={(e) => {
                  const val = e.target.value
                  if (!val) return
                  if (val === '__ALL_CARDS__') {
                    handleResetFilters()
                    return
                  }
                  const found = files.find(f => f.fileName === val)
                  if (found) handleOpenPreview(found)
                }}
                className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer truncate"
              >
                <option value="">Jump to Sheet / Master Database...</option>
                <option value="__ALL_CARDS__">📂 View All Spreadsheets Grid</option>

                {files.some(f => f.fileName === 'import_renewals.xlsx') && (
                  <optgroup label="🌟 Central Master Sheets">
                    {files.filter(f => f.fileName === 'import_renewals.xlsx').map(f => (
                      <option key={f.fileName} value={f.fileName}>
                        🔄 Policy Renewals (Master) ({f.totalRows} records)
                      </option>
                    ))}
                  </optgroup>
                )}

                {files.some(f => f.fileName !== 'import_renewals.xlsx') && (
                  <optgroup label="📁 Uploaded Spreadsheets & Batches">
                    {files.filter(f => f.fileName !== 'import_renewals.xlsx').map(f => (
                      <option key={f.fileName} value={f.fileName}>
                        {f.batchName} ({f.totalRows} leads)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Row 2: Date Presets & Day of Week Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            {/* Quick Date Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 flex items-center gap-1">
                <Calendar size={12} /> Date:
              </span>
              {DATE_PRESETS.map(preset => (
                <button
                  key={preset.value}
                  onClick={() => {
                    setDatePreset(preset.value as any)
                    if (preset.value !== 'custom') {
                      setCustomStartDate('')
                      setCustomEndDate('')
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    datePreset === preset.value
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-200'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Day of the Week Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <CalendarDays size={12} /> Day:
              </span>
              <select
                value={selectedDayOfWeek}
                onChange={e => setSelectedDayOfWeek(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {DAYS_OF_WEEK.map(day => (
                  <option key={day} value={day}>{day}</option>
                ))}
              </select>
            </div>

            {/* Toggle Advanced Filters */}
            <button
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                showAdvancedFilters || agentFilter !== 'all' || specificDate || datePreset === 'custom'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Filter size={12} />
              <span>More Filters</span>
              <ChevronDown size={12} className={`transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Row 3: Advanced Filter Details (Expandable) */}
          {(showAdvancedFilters || datePreset === 'custom' || specificDate) && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/70 p-3.5 rounded-2xl animate-in slide-in-from-top-2 duration-150">
              {/* Custom Date Range */}
              {datePreset === 'custom' && (
                <>
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={e => setCustomStartDate(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={e => setCustomEndDate(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              {/* Specific Date Picker */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Specific Calendar Date
                </label>
                <input
                  type="date"
                  value={specificDate}
                  onChange={e => setSpecificDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Agent Leads Filter */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Agent Tagged Sheets
                </label>
                <select
                  value={agentFilter}
                  onChange={e => setAgentFilter(e.target.value as any)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="all">All Sheets</option>
                  <option value="has_agent">With Agent Tagged Leads</option>
                  <option value="no_agent">Without Agent Tags</option>
                </select>
              </div>

              {/* Sort Order */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Sort Order
                </label>
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as any)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="newest">Newest Imported First</option>
                  <option value="oldest">Oldest Imported First</option>
                  <option value="rows_desc">Most Leads First</option>
                  <option value="rows_asc">Least Leads First</option>
                  <option value="name_asc">Sheet Name (A - Z)</option>
                </select>
              </div>
            </div>
          )}

          {/* Active Filter Chips Strip */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Active Filters:</span>
                
                {sheetSearch && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 text-slate-800 text-[11px] font-bold rounded-lg border border-slate-200">
                    Sheet: "{sheetSearch}"
                    <button onClick={() => setSheetSearch('')} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}

                {leadSearch && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-100 text-blue-900 text-[11px] font-bold rounded-lg border border-blue-200">
                    Lead: "{leadSearch}"
                    <button onClick={() => { setLeadSearch(''); setMatchingLeads([]); }} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}

                {datePreset !== 'all' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 text-slate-800 text-[11px] font-bold rounded-lg border border-slate-200">
                    Date: {DATE_PRESETS.find(p => p.value === datePreset)?.label}
                    <button onClick={() => setDatePreset('all')} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}

                {specificDate && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 text-slate-800 text-[11px] font-bold rounded-lg border border-slate-200">
                    Date: {specificDate}
                    <button onClick={() => setSpecificDate('')} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}

                {selectedDayOfWeek !== 'All Days' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 text-slate-800 text-[11px] font-bold rounded-lg border border-slate-200">
                    Day: {selectedDayOfWeek}
                    <button onClick={() => setSelectedDayOfWeek('All Days')} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}

                {agentFilter !== 'all' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-900 text-[11px] font-bold rounded-lg border border-amber-200">
                    {agentFilter === 'has_agent' ? 'With Agent Leads' : 'No Agent Leads'}
                    <button onClick={() => setAgentFilter('all')} className="hover:text-rose-600"><X size={12} /></button>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-black text-slate-500">
                  {activeFiltersCount > 0 
                    ? `Showing ${filteredFiles.length} of ${importedFiles.length} sheets` 
                    : `${importedFiles.length} sheets total`}
                </span>
                <button
                  onClick={handleResetFilters}
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                >
                  Reset All
                </button>
              </div>
            </div>
          )}
        </div>

        {/* GLOBAL LEAD SEARCH RESULTS DRAWER */}
        {leadSearch.trim() && (
          <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 p-5 rounded-3xl border border-blue-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-blue-600" />
                <h3 className="text-sm font-black text-slate-900">
                  Matching Leads in Database for "{leadSearch}"
                </h3>
                <span className="px-2 py-0.5 bg-blue-600 text-white text-[10px] font-black rounded-md">
                  {matchingLeads.length} Found
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Click "View in Sheet" to highlight and preview the exact row
              </span>
            </div>

            {matchingLeads.length === 0 && !leadSearchLoading ? (
              <p className="text-xs text-slate-500 italic py-2">
                No direct lead record matched "{leadSearch}". Spreadsheets below are filtered by batch name.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-56 overflow-y-auto pr-1">
                {matchingLeads.map(lead => {
                  const targetFile = files.find(f => {
                    const cleanBatch = f.batchName.toLowerCase().replace(/[^a-z0-9]/g, '')
                    const leadBatch = (lead.importName || 'direct_entry').toLowerCase().replace(/[^a-z0-9]/g, '')
                    return cleanBatch.includes(leadBatch) || leadBatch.includes(cleanBatch)
                  }) || files[0]

                  return (
                    <div
                      key={lead.id}
                      className="bg-white p-3.5 rounded-2xl border border-blue-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black text-slate-900 truncate" title={lead.clientName}>
                            {lead.clientName}
                          </h4>
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[9px] font-bold rounded">
                            {lead.status}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          {lead.clientPhone && (
                            <div className="flex items-center gap-1">
                              <Phone size={10} className="text-slate-400" />
                              <span>{lead.clientPhone}</span>
                            </div>
                          )}
                          {lead.vehicleNo && (
                            <div className="flex items-center gap-1">
                              <Car size={10} className="text-slate-400" />
                              <span className="font-mono">{lead.vehicleNo}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-1 text-[10px] text-slate-400">
                            <FileSpreadsheet size={10} />
                            <span className="truncate">Batch: <strong className="text-slate-700">{lead.importName || 'Direct Entry'}</strong></span>
                          </div>
                        </div>
                      </div>

                      {targetFile && (
                        <button
                          onClick={() => handleOpenPreview(targetFile, lead.clientName || lead.clientPhone || '')}
                          className="w-full py-1.5 px-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Eye size={12} /> View in {targetFile.batchName}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Success toast / banner */}
        {deleteSuccessMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-2xl text-xs font-bold flex items-center justify-between shadow-sm animate-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle size={16} className="text-emerald-600 shrink-0" />
              <span>{deleteSuccessMessage}</span>
            </div>
            <button onClick={() => setDeleteSuccessMessage('')} className="text-emerald-600 hover:text-emerald-800">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Error message */}
        {errorMessage && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-2xl text-xs font-bold flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => fetchFiles()} className="px-3 py-1 bg-rose-600 text-white rounded-lg text-[10px]">Retry</button>
          </div>
        )}

        {/* BULK ACTIONS TOOLBAR */}
        {isAdmin && filteredFiles.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 px-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                onClick={selectedFileNames.length === filteredFiles.length ? clearSelectedFiles : selectAllFiles}
                className="flex items-center gap-2 text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                {selectedFileNames.length > 0 && selectedFileNames.length === filteredFiles.length ? (
                  <CheckSquare size={16} className="text-blue-600" />
                ) : (
                  <Square size={16} className="text-slate-400" />
                )}
                <span>
                  {selectedFileNames.length > 0
                    ? `${selectedFileNames.length} sheet(s) selected`
                    : 'Select All Sheets'}
                </span>
              </button>
              {selectedFileNames.length > 0 && (
                <button
                  onClick={clearSelectedFiles}
                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 underline cursor-pointer"
                >
                  Clear Selection
                </button>
              )}
            </div>

            {selectedFileNames.length > 0 && (
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  onClick={() => promptDeleteFiles(selectedFileNames)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>Delete Selected ({selectedFileNames.length})</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Loading Spinner */}
        {loading ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-100 shadow-sm space-y-3">
            <RefreshCw className="animate-spin text-slate-400 mx-auto" size={32} />
            <p className="text-xs font-bold text-slate-500">Loading spreadsheet repository...</p>
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-100 shadow-sm space-y-3">
            <FileSpreadsheet className="text-slate-300 mx-auto" size={48} />
            {importedFiles.length === 0 ? (
              <>
                <h3 className="text-base font-black text-slate-800">No Spreadsheets Imported Yet</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  You have not imported any lead spreadsheets yet. Upload and map your spreadsheet to start managing batches.
                </p>
                <a
                  href="/data/import"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-black transition-all mt-2 cursor-pointer"
                >
                  <FileSpreadsheet size={15} />
                  <span>Import New Sheet</span>
                </a>
              </>
            ) : (
              <>
                <h3 className="text-base font-black text-slate-800">No Matching Spreadsheets</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  No spreadsheets matched your current search or date filters. Try changing your search query or resetting filters.
                </p>
                <button
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-black transition-all mt-2 cursor-pointer"
                >
                  Reset All Filters
                </button>
              </>
            )}
          </div>
        ) : (
          /* File Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredFiles.map(file => {
              const isSelected = selectedFileNames.includes(file.fileName)
              const cleanTitle = (file as any).displayName || file.fileName.replace(/^import_/, '').replace(/\.(xlsx|csv)$/, '').replace(/_/g, ' ') + '.xlsx'

              return (
                <div 
                  key={file.fileName}
                  className={`bg-white rounded-2xl border transition-all p-5 flex flex-col justify-between space-y-4 group relative ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-md bg-blue-50/10'
                      : 'border-slate-100 shadow-sm hover:shadow-md'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {isAdmin && (
                          <button
                            onClick={() => toggleSelectFile(file.fileName)}
                            className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                            title={isSelected ? 'Deselect sheet' : 'Select sheet'}
                          >
                            {isSelected ? (
                              <CheckSquare size={18} className="text-blue-600" />
                            ) : (
                              <Square size={18} className="text-slate-300 group-hover:text-slate-400" />
                            )}
                          </button>
                        )}
                        <div className="h-10 w-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center shrink-0">
                          <FileSpreadsheet size={20} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 justify-end">
                        {file.dayOfWeek && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-md">
                            {file.dayOfWeek}
                          </span>
                        )}
                        {file.agentCount > 0 && (
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-[10px] font-black rounded-lg border border-amber-200 flex items-center gap-1">
                            <AlertCircle size={11} /> {file.agentCount} Agent
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-black text-slate-900 group-hover:text-blue-600 transition-colors truncate" title={file.fileName}>
                        {cleanTitle}
                      </h3>
                      <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                        Batch: <span className="text-slate-700 font-extrabold">{file.batchName}</span>
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-[11px]">
                      <div>
                        <span className="text-slate-400 font-bold block text-[9px] uppercase">Total Rows</span>
                        <span className="font-black text-slate-800">{file.totalRows} leads</span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-bold block text-[9px] uppercase">File Size</span>
                        <span className="font-black text-slate-800">{formatFileSize(file.sizeBytes)}</span>
                      </div>
                    </div>

                    {/* IMPORT DATE, DAY, AND TIME BADGES */}
                    <div className="pt-2 text-[11px] space-y-1.5 border-t border-slate-100">
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          📅 Imported:
                        </span>
                        <span className="font-extrabold text-slate-800 bg-slate-100/70 px-2 py-0.5 rounded-md">
                          {file.dayOfWeek ? `${file.dayOfWeek}, ` : ''}{formatDateTime(file.importedAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          🔄 Last Synced:
                        </span>
                        <span className="font-semibold text-slate-600">
                          {formatDateTime(file.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        onClick={() => {
                          if (file.fileName === 'import_renewals.xlsx') {
                            setActivePageTab('renewals')
                          } else {
                            handleOpenPreview(file, leadSearch)
                          }
                        }}
                        className="flex-1 py-2 px-3 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye size={14} /> {file.fileName === 'import_renewals.xlsx' ? 'Manage Renewals' : 'Preview Sheet'}
                      </button>
                      <a
                        href={file.downloadUrl}
                        download={file.fileName}
                        className="py-2 px-3 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download size={14} /> Download
                      </a>
                      {isAdmin && (
                        <button
                          onClick={() => promptDeleteFiles([file.fileName])}
                          className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-all cursor-pointer border border-transparent hover:border-rose-100"
                          title="Delete this spreadsheet"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {activePageTab === 'renewals' && (
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900">🔄 Policy Renewals (Master)</h2>
              <p className="text-xs text-slate-500 mt-0.5 font-medium">
                Search active policies, expiry dates, sales agent creation details, and download the synced XLSX file.
              </p>
            </div>
            {previewData?.downloadUrl && (
              <a
                href={previewData.downloadUrl}
                download="import_renewals.xlsx"
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-md cursor-pointer whitespace-nowrap"
              >
                <Download size={14} /> Download XLSX
              </a>
            )}
          </div>

          {previewLoading ? (
            <div className="p-16 text-center space-y-3">
              <RefreshCw className="animate-spin text-blue-600 mx-auto" size={36} />
              <p className="text-xs font-bold text-slate-600">Reading renewals master sheet from server database...</p>
            </div>
          ) : previewData ? (
            <div className="space-y-4">
              {/* Search & filters inline */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input
                    type="text"
                    placeholder="Search within sheet rows (name, phone, vehicle, insurer)..."
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 pl-9 pr-8 text-xs outline-none focus:ring-2 focus:ring-blue-500 transition-all font-semibold"
                    value={previewSearch}
                    onChange={e => {
                      setPreviewSearch(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                  {previewSearch && (
                    <button
                      onClick={() => setPreviewSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                  <span>Filtered: <strong className="text-slate-900">{filteredPreviewRows.length}</strong></span>

                  {/* Rows per page selector */}
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-[11px] text-slate-400 font-semibold">Rows:</span>
                    <select
                      value={rowsPerPage}
                      onChange={e => {
                        const val = e.target.value === 'all' ? 'all' : Number(e.target.value)
                        setRowsPerPage(val)
                        setCurrentPage(1)
                        if (val === 'all' && previewData && previewData.rows.length < (previewData.totalRows || 0)) {
                          reloadPreview(expiryMonthFilter, expiryYearFilter, previewCityFilter, true)
                        }
                      }}
                      className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none"
                    >
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={250}>250</option>
                      <option value={500}>500</option>
                      <option value={1000}>1000</option>
                      <option value="all">All ({previewData.totalRows || previewData.rows.length})</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Expiry filter inline */}
              <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 p-4 rounded-2xl border border-blue-200">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-2">
                    <CalendarDays size={16} className="text-blue-600" />
                    <span className="text-xs font-black text-slate-800">Filter by Expiry (IST Only):</span>
                    <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 text-[10px] font-black rounded uppercase tracking-wider">IST Asia/Kolkata</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={expiryDateTypeFilter}
                      onChange={e => setExpiryDateTypeFilter(e.target.value as any)}
                      className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      title="Choose which expiry date column to filter"
                    >
                      <option value="all">All Dates (Insurance / Fitness / Permit)</option>
                      <option value="insurance">Insurance Expiry</option>
                      <option value="fitness">Fitness Expiry</option>
                      <option value="permit">Permit Expiry</option>
                    </select>
                    <select
                      value={expiryMonthFilter}
                      onChange={e => handleExpiryMonthChange(Number(e.target.value))}
                      className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {MONTH_NAMES.map((name, idx) => (
                        <option key={idx} value={idx}>{name}</option>
                      ))}
                    </select>
                    <select
                      value={expiryYearFilter}
                      onChange={e => {
                        setExpiryYearFilter(Number(e.target.value))
                        if (expiryMonthFilter > 0) {
                          handleExpiryMonthChange(expiryMonthFilter)
                        }
                      }}
                      className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>

                  {expiryMonthFilter > 0 && (
                    <div className="flex items-center gap-2 ml-auto">
                      <span className="px-3 py-1 bg-indigo-600 text-white text-xs font-black rounded-lg shadow-sm">
                        {filteredPreviewRows.length} leads in {MONTH_NAMES[expiryMonthFilter]} {expiryYearFilter}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Inline Data Table */}
              <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-inner">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-100 sticky top-0 z-10 text-[11px] font-black uppercase tracking-wider">
                      <th className="px-4 py-3 border-b border-slate-700 w-12 text-center">#</th>
                      {previewData.headers.map((header, idx) => (
                        <th 
                          key={idx} 
                          onClick={() => handleSortColumn(idx)}
                          className="px-4 py-3 border-b border-slate-700 whitespace-nowrap cursor-pointer hover:bg-slate-800 transition-colors"
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{header || `Col ${idx + 1}`}</span>
                            <ArrowUpDown size={11} className="opacity-50" />
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedRows.length === 0 ? (
                      <tr>
                        <td colSpan={previewData.headers.length + 1} className="py-12 text-center text-slate-400 font-semibold">
                          No matching rows found in this spreadsheet.
                        </td>
                      </tr>
                    ) : (
                      paginatedRows.map((row, rIdx) => {
                        const globalRowNumber = rowsPerPage === 'all' ? rIdx + 1 : (currentPage - 1) * (rowsPerPage as number) + rIdx + 1

                        return (
                          <tr 
                            key={rIdx}
                            className={`transition-colors ${
                              rIdx % 2 === 0 ? 'bg-white hover:bg-slate-50/80' : 'bg-slate-50/40 hover:bg-slate-100/60'
                            }`}
                          >
                            <td className="px-4 py-3 text-slate-400 font-mono text-[10px] text-center">{globalRowNumber}</td>
                            {previewData.headers.map((header, cIdx) => {
                              const rawVal = row[cIdx] !== undefined && row[cIdx] !== null ? String(row[cIdx]) : ''
                              const isDateCol = /date|expiry|exp|due|dob|reg_date|validity|permit|fitness|insurance|puc|pucc|passing|tax/i.test(header) ||
                                /^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(rawVal) ||
                                /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(rawVal) ||
                                (/^\d{5}(\.\d+)?$/.test(rawVal) && parseFloat(rawVal) > 30000 && parseFloat(rawVal) < 70000)
                              const val = isDateCol ? formatDateDMY(rawVal, rawVal) : rawVal

                              return (
                                <td key={cIdx} className="px-4 py-3 whitespace-nowrap font-medium text-slate-800 font-mono">
                                  {val ? (
                                    val.startsWith('http') ? (
                                      <a href={val} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 underline font-extrabold">
                                        View PDF
                                      </a>
                                    ) : val
                                  ) : (
                                    <span className="text-slate-300 italic text-[10px]">—</span>
                                  )}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Inline Pagination Controls */}
              {totalFilteredRows > 0 && rowsPerPage !== 'all' && totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs font-bold text-slate-600">
                  <span>
                    Showing rows <strong className="text-slate-900">{startRowIdx}</strong> to <strong className="text-slate-900">{endRowIdx}</strong> of <strong className="text-slate-900">{totalFilteredRows}</strong>
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                      disabled={currentPage === 1}
                      className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="px-3 py-1 bg-slate-100 rounded-lg text-xs font-bold text-slate-800">
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-12 text-center text-slate-400 font-semibold bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              No active renewals master file found in storage. Try importing a sheet batch or reloading.
            </div>
          )}
        </div>
      )}

        {/* LIVE SPREADSHEET PREVIEW MODAL */}
        {selectedFile && selectedFile.fileName !== 'import_renewals.xlsx' && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl w-full max-w-7xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-slate-100 animate-in zoom-in duration-150">
              
              {/* Modal Header */}
              <div className="p-5 sm:p-6 bg-slate-900 text-white flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 bg-emerald-500/20 text-emerald-400 rounded-xl flex items-center justify-center shrink-0">
                    <FileSpreadsheet size={22} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-black tracking-tight truncate">{selectedFile.fileName}</h3>
                    <p className="text-xs text-slate-400 truncate">
                      Batch: <span className="text-slate-200 font-bold">{selectedFile.batchName}</span> • Imported on <span className="text-emerald-400 font-bold">{selectedFile.dayOfWeek ? `${selectedFile.dayOfWeek}, ` : ''}{formatDateTime(selectedFile.importedAt)}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <select
                    value={selectedFile.fileName || ''}
                    onChange={(e) => {
                      const found = files.find(f => f.fileName === e.target.value)
                      if (found) handleOpenPreview(found)
                    }}
                    className="bg-white border border-slate-200 text-slate-900 rounded-xl px-3 py-2 text-xs font-black outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm transition-all cursor-pointer hidden md:block"
                  >
                    {files.filter(f => f.fileName !== 'import_renewals.xlsx').map(f => (
                      <option key={f.fileName} value={f.fileName} className="bg-white text-slate-900 font-bold py-1">
                        {f.batchName} ({f.totalRows} leads{f.agentCount > 0 ? ` • ${f.agentCount} Agent` : ''})
                      </option>
                    ))}
                  </select>

                  {previewData?.downloadUrl && (
                    <a
                      href={previewData.downloadUrl}
                      download={selectedFile.fileName}
                      className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-md cursor-pointer whitespace-nowrap"
                    >
                      <Download size={14} /> Download XLSX
                    </a>
                  )}
                  <button
                    onClick={handleClosePreview}
                    className="p-2 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Modal Body / Table Preview */}
              <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4">
                {previewLoading ? (
                  <div className="p-16 text-center space-y-4">
                    <RefreshCw className="animate-spin text-blue-600 mx-auto" size={36} />
                    <p className="text-xs font-bold text-slate-600">Loading spreadsheet records from database...</p>
                    <button
                      onClick={handleClosePreview}
                      className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : previewError ? (
                  <div className="p-12 text-center space-y-4">
                    <div className="w-12 h-12 bg-rose-50 border border-rose-100 rounded-2xl flex items-center justify-center text-rose-600 mx-auto">
                      <AlertCircle size={24} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-slate-800">Unable to load spreadsheet</h4>
                      <p className="text-xs text-rose-600 font-medium max-w-md mx-auto">{previewError}</p>
                    </div>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        onClick={() => selectedFile && handleOpenPreview(selectedFile, previewSearch)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw size={14} /> Retry
                      </button>
                      <button
                        onClick={handleClosePreview}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : previewData ? (
                  <div className="space-y-4">
                    {/* Header Controls inside preview */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                      <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        <input
                          type="text"
                          placeholder="Search within sheet rows (name, phone, vehicle, agent, city)..."
                          className="w-full bg-white border border-slate-200 rounded-xl py-2 pl-9 pr-8 text-xs outline-none focus:ring-2 focus:ring-blue-500 transition-all font-semibold"
                          value={previewSearch}
                          onChange={e => {
                            setPreviewSearch(e.target.value)
                            setCurrentPage(1)
                          }}
                        />
                        {previewSearch && (
                          <button
                            onClick={() => setPreviewSearch('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                        {/* Agent Toggle */}
                        {(() => {
                          const actualAgentCount = previewData.isAgentRows 
                            ? previewData.isAgentRows.filter(Boolean).length 
                            : (previewData.agentRowsCount || 0)
                          const actualDirectCount = Math.max(0, previewData.rows.length - actualAgentCount)
                          
                          if (actualAgentCount === 0 && (previewData.agentRowsCount || 0) === 0) return null

                          return (
                            <div className="flex items-center bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm">
                              <button
                                onClick={() => setPreviewAgentFilter('all')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                  previewAgentFilter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                All ({previewData.totalRows || previewData.rows.length})
                              </button>
                              <button
                                onClick={() => setPreviewAgentFilter('agent')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                                  previewAgentFilter === 'agent' ? 'bg-amber-400 text-amber-950 font-black shadow-sm' : 'text-amber-800 hover:bg-amber-50'
                                }`}
                              >
                                <AlertCircle size={11} className="text-amber-950" /> Agent ({actualAgentCount})
                              </button>
                              <button
                                onClick={() => setPreviewAgentFilter('direct')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                  previewAgentFilter === 'direct' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Direct ({actualDirectCount})
                              </button>
                            </div>
                          )
                        })()}

                        <span>Filtered: <strong className="text-slate-900">{filteredPreviewRows.length}</strong></span>
                        {Boolean(previewData.totalRows && previewData.totalRows > previewData.rows.length) && (
                          <div className="flex items-center gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-xl font-semibold">
                            <span>Previewing first {previewData.rows.length} of {previewData.totalRows} leads</span>
                            <button
                              type="button"
                              onClick={() => reloadPreview(expiryMonthFilter, expiryYearFilter, previewCityFilter, true)}
                              className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-amber-950 rounded font-black text-[10px] transition-all cursor-pointer shadow-sm"
                            >
                              ⚡ Load All {previewData.totalRows} Leads
                            </button>
                          </div>
                        )}

                        {/* Lead Selection Controls */}
                        {selectedPreviewIndices.size > 0 ? (
                          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-xl">
                            <span className="text-xs font-bold text-indigo-900">
                              {selectedPreviewIndices.size} selected
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedPreviewIndices(new Set())}
                              className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedPreviewIndices(new Set(filteredPreviewRows.map((_, i) => i)))}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                          >
                            Select All ({filteredPreviewRows.length})
                          </button>
                        )}

                        {/* Rows per page selector */}
                        <div className="flex items-center gap-1.5 ml-auto">
                          <span className="text-[11px] text-slate-400 font-semibold">Rows:</span>
                          <select
                            value={rowsPerPage}
                            onChange={e => {
                              const val = e.target.value === 'all' ? 'all' : Number(e.target.value)
                              setRowsPerPage(val)
                              setCurrentPage(1)
                              if (val === 'all' && previewData && previewData.rows.length < (previewData.totalRows || 0)) {
                                reloadPreview(expiryMonthFilter, expiryYearFilter, previewCityFilter, true)
                              }
                            }}
                            className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none"
                          >
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                            <option value={250}>250</option>
                            <option value={500}>500</option>
                            <option value={1000}>1000</option>
                            <option value="all">All ({previewData.totalRows || previewData.rows.length})</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* ========= MONTHLY FILTER + ASSIGNMENT PANEL ========= */}
                    <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 p-4 rounded-2xl border border-blue-200 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex items-center gap-2">
                          <CalendarDays size={16} className="text-blue-600" />
                          <span className="text-xs font-black text-slate-800">Filter by Expiry Month:</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={expiryMonthFilter}
                            onChange={e => handleExpiryMonthChange(Number(e.target.value))}
                            className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          >
                            {MONTH_NAMES.map((name, idx) => (
                              <option key={idx} value={idx}>{name}</option>
                            ))}
                          </select>
                          <select
                            value={expiryYearFilter}
                            onChange={e => handleExpiryYearChange(Number(e.target.value))}
                            className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          >
                            <option value={0}>All Years</option>
                            {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                              <option key={y} value={y}>{y}</option>
                            ))}
                          </select>
                          <select
                            value={previewCityFilter}
                            onChange={e => {
                              const val = e.target.value
                              setPreviewCityFilter(val)
                              setCurrentPage(1)
                              setSelectedPreviewIndices(new Set())
                              reloadPreview(expiryMonthFilter, expiryYearFilter, val)
                            }}
                            className="bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          >
                            <option value="all">All Leads (No Branch Filter)</option>
                            <option value="morbi">Morbi Branch</option>
                          </select>
                        </div>

                        {(expiryMonthFilter > 0 || expiryYearFilter > 0 || previewCityFilter !== 'all') && (
                          <div className="flex items-center gap-2 ml-auto">
                            <span className="px-3 py-1 bg-indigo-600 text-white text-xs font-black rounded-lg shadow-sm">
                              {previewData.totalRows || filteredPreviewRows.length} leads {previewCityFilter !== 'all' ? `(${previewCityFilter.toUpperCase()})` : ''} • {expiryMonthFilter > 0 ? MONTH_NAMES[expiryMonthFilter] : 'All Months'} {expiryYearFilter > 0 ? expiryYearFilter : 'All Years'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Executive Selection Panel */}
                      <div className="bg-white rounded-2xl border border-blue-200 p-4 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                            <UserCheck size={16} className="text-indigo-600" />
                            Select Sales Executives for {expiryMonthFilter > 0 ? `${MONTH_NAMES[expiryMonthFilter]} ${expiryYearFilter || ''}` : expiryYearFilter > 0 ? `Year ${expiryYearFilter}` : 'All Months'}
                            {previewCityFilter !== 'all' && (
                              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-black rounded uppercase">
                                {previewCityFilter}
                              </span>
                            )}
                          </h4>
                            {!execsLoading && (
                              <span className="text-[10px] font-bold text-slate-500">
                                {selectedExecIds.length} of {availableExecs.length} selected
                              </span>
                            )}
                          </div>

                          {/* Capacity / Quota Settings (Decided by Master Admin Every Time) */}
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                              <div>
                                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                  <Sliders size={14} className="text-indigo-600" />
                                  Decide Quota per Sales Executive:
                                </span>
                                <p className="text-[11px] text-slate-500 mt-0.5 font-medium">
                                  Decide how many leads each person receives this run, or distribute all equally. Sorts by expiry date with balanced early, mid, & late groups.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setMaxLeadsPerExec('all')}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer border ${
                                    maxLeadsPerExec === 'all'
                                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  All (No Limit)
                                </button>
                                {[100, 130, 150, 200].map(val => (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => setMaxLeadsPerExec(val)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer border ${
                                      maxLeadsPerExec === val
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {val} each
                                  </button>
                                ))}
                                <div className={`flex items-center gap-1.5 bg-white border rounded-lg px-2.5 py-1 transition-all ${
                                  typeof maxLeadsPerExec === 'number' && ![100, 130, 150, 200].includes(maxLeadsPerExec)
                                    ? 'border-indigo-600 ring-2 ring-indigo-500/20'
                                    : 'border-slate-200'
                                }`}>
                                  <span className="text-[11px] text-slate-500 font-bold">Custom:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={50000}
                                    value={maxLeadsPerExec === 'all' ? '' : maxLeadsPerExec}
                                    onChange={e => {
                                      const raw = e.target.value.trim()
                                      if (!raw) {
                                        setMaxLeadsPerExec('all')
                                      } else {
                                        const val = parseInt(raw, 10)
                                        setMaxLeadsPerExec(isNaN(val) || val <= 0 ? 'all' : val)
                                      }
                                    }}
                                    placeholder="e.g. 130"
                                    className="w-20 text-xs font-black text-indigo-700 outline-none text-center bg-transparent"
                                  />
                                  <span className="text-[10px] text-slate-400 font-bold">each</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {execsLoading ? (
                            <div className="flex items-center gap-2 py-4 justify-center">
                              <RefreshCw size={14} className="animate-spin text-blue-500" />
                              <span className="text-xs font-bold text-slate-500">Loading executives...</span>
                            </div>
                          ) : availableExecs.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-3">No active sales executives found.</p>
                          ) : (
                            <div className="relative min-h-[50px]">
                              <button
                                type="button"
                                onClick={() => setExecDropdownOpen(!execDropdownOpen)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 flex items-center justify-between shadow-sm cursor-pointer hover:bg-slate-50 transition-all focus:ring-2 focus:ring-indigo-500/25 outline-none"
                              >
                                <span className="truncate max-w-[90%]">
                                  {selectedExecIds.length === 0
                                    ? 'Choose Sales Persons...'
                                    : selectedExecIds.length === availableExecs.length
                                    ? 'All Sales Persons Selected'
                                    : `${selectedExecIds.length} Sales Persons Selected (${
                                        availableExecs
                                          .filter(e => selectedExecIds.includes(e.id))
                                          .map(e => e.fullName.split(' ')[0])
                                          .join(', ')
                                      })`
                                  }
                                </span>
                                <ChevronDown size={14} className={`text-slate-500 transition-transform shrink-0 ${execDropdownOpen ? 'rotate-180' : ''}`} />
                              </button>

                              {execDropdownOpen && (
                                <div className="absolute z-[9999] left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto p-2 space-y-1">
                                  {availableExecs.map(exec => {
                                    const isSelected = selectedExecIds.includes(exec.id)
                                    return (
                                      <div
                                        key={exec.id}
                                        onClick={() => {
                                          setSelectedExecIds(prev =>
                                            isSelected ? prev.filter(id => id !== exec.id) : [...prev, exec.id]
                                          )
                                        }}
                                        className="flex items-center justify-between p-2 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                                      >
                                        <div className="flex items-center gap-2.5">
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => {}} // Handled by parent wrapper div click
                                            className="h-4 w-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 pointer-events-none"
                                          />
                                          <div className="flex flex-col">
                                            <span className="text-xs font-bold text-slate-800">{exec.fullName}</span>
                                            <span className="text-[10px] font-semibold text-slate-400">{exec.roleName} • {exec.currentlyAssignedCount} allotted</span>
                                          </div>
                                        </div>
                                        <div className="text-[10px] font-semibold">
                                          {exec.isOnExtendedLeave ? (
                                            <span className="px-2 py-0.5 bg-amber-50 text-amber-600 rounded-md font-bold">⚠️ On Leave ({exec.leaveDays} days)</span>
                                          ) : exec.isCurrentlyOnLeave ? (
                                            <span className="px-2 py-0.5 bg-orange-50 text-orange-500 rounded-md font-bold">🕐 Away</span>
                                          ) : (
                                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded-md font-bold">✅ Active</span>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Allot Button + Dynamic Lead Distribution Calculation */}
                          {(() => {
                            const hasManualSelection = selectedPreviewIndices.size > 0
                            const totalAvailable = hasManualSelection 
                              ? selectedPreviewIndices.size 
                              : (previewData?.totalRows !== undefined && previewData.totalRows !== null ? previewData.totalRows : filteredPreviewRows.length)
                            const execCount = selectedExecIds.length
                            let targetTotal = totalAvailable
                            let perPerson = execCount > 0 ? Math.ceil(targetTotal / execCount) : 0

                            if (!hasManualSelection && maxLeadsPerExec !== 'all' && execCount > 0) {
                              targetTotal = Math.min(totalAvailable, execCount * Number(maxLeadsPerExec))
                              perPerson = Math.min(Number(maxLeadsPerExec), Math.ceil(targetTotal / execCount))
                            }

                            const earlyShare = Math.floor(perPerson / 3)
                            const midShare = Math.floor(perPerson / 3)
                            const lateShare = perPerson - (earlyShare + midShare)

                            return (
                              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
                                <div className="text-xs font-semibold text-slate-600">
                                  <strong>{targetTotal}</strong> leads will be distributed via balanced round-robin across <strong>{execCount}</strong> executives
                                  {execCount > 0 && targetTotal > 0 && (
                                    <div className="text-indigo-600 font-bold mt-0.5 text-[11px]">
                                      (~{perPerson} leads each: {earlyShare} early, {midShare} mid, {lateShare} late expiry dates)
                                      {maxLeadsPerExec !== 'all' && (
                                        <span className="ml-1.5 text-slate-500 font-medium">(quota: max {maxLeadsPerExec} each)</span>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <button
                                  onClick={handleAssignLeads}
                                  disabled={assigning || execCount === 0 || targetTotal === 0}
                                  className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-sm font-black rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {assigning ? (
                                    <><RefreshCw size={16} className="animate-spin" /> Allotting...</>
                                  ) : (
                                    <><Users size={16} /> Allot {targetTotal} Leads {maxLeadsPerExec !== 'all' ? `(Max ${maxLeadsPerExec} each)` : `(~${perPerson} each)`}</>
                                  )}
                                </button>
                              </div>
                            )
                          })()}

                          {/* Allotment Result */}
                          {assignResult && (
                            <div className={`p-4 rounded-xl border ${
                              assignResult.error
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            }`}>
                              {assignResult.error ? (
                                <p className="text-xs font-bold">❌ {assignResult.error}</p>
                              ) : (
                                <div className="space-y-2">
                                  <p className="text-sm font-black">✅ {assignResult.message}</p>
                                  {assignResult.distribution && (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                                      {assignResult.distribution.map((d: any) => (
                                        <div key={d.id} className="bg-white p-2 rounded-lg text-xs">
                                          <span className="font-black text-slate-800">{d.name}</span>
                                          <span className="text-emerald-600 font-bold ml-1">→ {d.leadsAssigned} leads allotted</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                    {/* Scrollable Data Table */}
                    <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-[58vh] shadow-inner">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-900 text-slate-100 sticky top-0 z-10 text-[11px] font-black uppercase tracking-wider">
                            <th className="px-3 py-3 border-b border-slate-700 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={
                                  filteredPreviewRows.length > 0 &&
                                  filteredPreviewRows.every((_, idx) => selectedPreviewIndices.has(idx))
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedPreviewIndices(new Set(filteredPreviewRows.map((_, i) => i)))
                                  } else {
                                    setSelectedPreviewIndices(new Set())
                                  }
                                }}
                                className="h-4 w-4 rounded border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                title="Select all filtered leads"
                              />
                            </th>
                            <th className="px-4 py-3 border-b border-slate-700 w-12 text-center">#</th>
                            {previewData.headers.map((header, idx) => {
                              const isAgentCol = header.toLowerCase().trim() === 'agent'
                              return (
                                <th 
                                  key={idx} 
                                  onClick={() => handleSortColumn(idx)}
                                  className={`px-4 py-3 border-b border-slate-700 whitespace-nowrap cursor-pointer hover:bg-slate-800 transition-colors ${
                                    isAgentCol ? 'bg-amber-400 text-amber-950 font-black' : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span>{header || `Col ${idx + 1}`}</span>
                                    <ArrowUpDown size={11} className={isAgentCol ? 'text-amber-950 opacity-80' : 'opacity-50'} />
                                  </div>
                                </th>
                              )
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {paginatedRows.length === 0 ? (
                            <tr>
                              <td colSpan={previewData.headers.length + 2} className="py-12 text-center text-slate-400 font-semibold">
                                No matching rows found in this spreadsheet.
                              </td>
                            </tr>
                          ) : (
                            paginatedRows.map((row, rIdx) => {
                              const globalRowNumber = rowsPerPage === 'all' ? rIdx + 1 : (currentPage - 1) * (rowsPerPage as number) + rIdx + 1
                              const globalFilteredIndex = rowsPerPage === 'all' ? rIdx : (currentPage - 1) * (rowsPerPage as number) + rIdx
                              const isSelected = selectedPreviewIndices.has(globalFilteredIndex)
                              const origIdx = previewData.rows.indexOf(row)
                              const isAgentRow = Boolean(
                                (previewData.isAgentRows && origIdx !== -1 && previewData.isAgentRows[origIdx]) ||
                                (previewData.agentColIdx !== -1 && String(row[previewData.agentColIdx] || '').toLowerCase().trim() === 'agent') ||
                                String(row[1] || '').includes('[Agent]')
                              )

                              return (
                                <tr 
                                  key={rIdx}
                                  onClick={(e) => {
                                    if ((e.target as HTMLElement).tagName === 'A') return
                                    setSelectedPreviewIndices(prev => {
                                      const next = new Set(prev)
                                      if (next.has(globalFilteredIndex)) {
                                        next.delete(globalFilteredIndex)
                                      } else {
                                        next.add(globalFilteredIndex)
                                      }
                                      return next
                                    })
                                  }}
                                  className={`transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-indigo-100/90 hover:bg-indigo-200/90 font-bold border-l-4 border-indigo-600'
                                      : isAgentRow 
                                      ? 'bg-amber-100/85 hover:bg-amber-200/85 font-bold text-amber-950 border-l-4 border-amber-500 shadow-sm' 
                                      : rIdx % 2 === 0 ? 'bg-white hover:bg-slate-50/80' : 'bg-slate-50/40 hover:bg-slate-100/60'
                                  }`}
                                >
                                  <td className="px-3 py-3 text-center w-10" onClick={e => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => {
                                        setSelectedPreviewIndices(prev => {
                                          const next = new Set(prev)
                                          if (next.has(globalFilteredIndex)) {
                                            next.delete(globalFilteredIndex)
                                          } else {
                                            next.add(globalFilteredIndex)
                                          }
                                          return next
                                        })
                                      }}
                                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                    />
                                  </td>
                                  <td className="px-4 py-3 text-slate-400 font-mono text-[10px] text-center">{globalRowNumber}</td>
                                  {previewData.headers.map((header, cIdx) => {
                                    const rawVal = row[cIdx] !== undefined && row[cIdx] !== null ? String(row[cIdx]) : ''
                                    const isAgentCol = cIdx === previewData.agentColIdx || header.toLowerCase().trim() === 'agent'
                                    const isAgentCell = isAgentCol && rawVal.toLowerCase().trim() === 'agent'
                                    const isDirectCell = isAgentCol && rawVal.toLowerCase().trim() === 'direct'
                                    const isDateCol = !isAgentCol && (/date|expiry|exp|due|dob|reg_date|validity|permit|fitness|insurance|puc|pucc|passing|tax/i.test(header) ||
                                      /^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(rawVal) ||
                                      /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(rawVal) ||
                                      (/^\d{5}(\.\d+)?$/.test(rawVal) && parseFloat(rawVal) > 30000 && parseFloat(rawVal) < 70000))
                                    const val = isDateCol ? formatDateDMY(rawVal, rawVal) : rawVal

                                    return (
                                      <td key={cIdx} className="px-4 py-3 whitespace-nowrap">
                                        {isAgentCell ? (
                                          <span className="px-2.5 py-1 bg-amber-400 text-amber-950 border border-amber-500 rounded-lg text-[10px] font-black uppercase tracking-wide inline-flex items-center gap-1 shadow-sm">
                                            <AlertCircle size={11} className="text-amber-950" /> AGENT
                                          </span>
                                        ) : isDirectCell ? (
                                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-bold uppercase">
                                            Direct
                                          </span>
                                        ) : cIdx === 1 && rawVal.includes('[Agent]') ? (
                                          <div className="flex items-center gap-1.5">
                                            <span>{rawVal.replace('[Agent]', '').trim()}</span>
                                            <span className="px-1.5 py-0.5 bg-amber-300 text-amber-950 border border-amber-400 rounded text-[9px] font-black uppercase tracking-wide shadow-sm">
                                              AGENT
                                            </span>
                                          </div>
                                        ) : val ? (
                                          val
                                        ) : (
                                          <span className="text-slate-300 italic text-[10px]">—</span>
                                        )}
                                      </td>
                                    )
                                  })}
                                </tr>
                              )
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination Controls */}
                    {totalFilteredRows > 0 && rowsPerPage !== 'all' && totalPages > 1 && (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs font-bold text-slate-600">
                        <span>
                          Showing rows <strong className="text-slate-900">{startRowIdx}</strong> to <strong className="text-slate-900">{endRowIdx}</strong> of <strong className="text-slate-900">{totalFilteredRows}</strong>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                            disabled={currentPage === 1}
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <span className="px-3 py-1 bg-slate-100 rounded-lg text-xs font-bold text-slate-800">
                            Page {currentPage} of {totalPages}
                          </span>
                          <button
                            onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                            disabled={currentPage === totalPages}
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle size={14} className="text-emerald-500" /> Synced with database records
                </span>
                <button
                  onClick={handleClosePreview}
                  className="px-5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Close Preview
                </button>
              </div>

            </div>
          </div>
        )}

        {/* DELETE CONFIRMATION MODAL */}
        {deleteModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-100 space-y-5 animate-in zoom-in duration-150">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 size={24} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Delete {filesToDelete.length === 1 ? 'Spreadsheet' : `${filesToDelete.length} Spreadsheets`}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    This action will permanently delete the selected file(s).
                  </p>
                </div>
              </div>

              {/* List of files being deleted */}
              <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 max-h-36 overflow-y-auto space-y-1 text-xs">
                {filesToDelete.map((fn, idx) => (
                  <div key={fn} className="flex items-center gap-2 text-slate-700 font-semibold truncate">
                    <span className="text-slate-400 text-[10px] font-mono">{idx + 1}.</span>
                    <span className="truncate">{fn}</span>
                  </div>
                ))}
              </div>

              {/* Option to also delete leads from DB */}
              <label className="flex items-start gap-3 p-3 bg-amber-50/70 border border-amber-200/80 rounded-2xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteAssociatedLeads}
                  onChange={e => setDeleteAssociatedLeads(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600 focus:ring-rose-500 border-slate-300 cursor-pointer"
                />
                <div className="text-xs">
                  <span className="font-black text-amber-900 block">
                    Also delete associated leads from database
                  </span>
                  <span className="text-amber-700 text-[11px] block mt-0.5 leading-snug">
                    Removes all lead records, call logs, and allotments imported in this batch.
                  </span>
                </div>
              </label>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => { setDeleteModalOpen(false); setFilesToDelete([]); }}
                  disabled={isDeleting}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteFiles}
                  disabled={isDeleting}
                  className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Confirm Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PURGE LEADS MODAL */}
        {purgeModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-slate-100 space-y-5 animate-in zoom-in duration-150 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <Trash2 size={24} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Purge Leads by Batch / Recent Import
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Permanently delete incomplete or erroneous imports with all child records.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setPurgeModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Mode Tabs */}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => { setPurgeAllLeads(false); setPurgePreviewCount(null); setPurgeConfirmText(''); }}
                  className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                    !purgeAllLeads ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Filter by Batch / Time
                </button>
                <button
                  type="button"
                  onClick={() => { setPurgeAllLeads(true); setPurgePreviewCount(null); setPurgeConfirmText(''); }}
                  className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                    purgeAllLeads ? 'bg-rose-600 text-white shadow-sm' : 'text-rose-600 hover:bg-rose-50'
                  }`}
                >
                  🔥 Purge ALL Leads
                </button>
              </div>

              {/* Status Message */}
              {purgeStatusMessage && (
                <div className={`p-3.5 rounded-2xl text-xs font-bold ${purgeStatusMessage.includes('Success') || purgeStatusMessage.includes('purged') ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                  {purgeStatusMessage}
                </div>
              )}

              {/* Form Controls */}
              <div className="space-y-4 text-xs">
                {purgeAllLeads ? (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2 text-rose-900">
                    <div className="flex items-center gap-2 font-black text-xs text-rose-700">
                      <AlertTriangle size={16} />
                      <span>Complete Database Leads Wipe</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-rose-700/90 font-medium">
                      This will permanently purge <strong>ALL leads</strong> currently stored in the database. All linked records (notes, submissions, quotes, allotments, and audit logs) will be safely deleted with cascading cleanup.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Batch / Sheet Name Filter (Optional)
                      </label>
                      <input
                        type="text"
                        value={purgeBatchName}
                        onChange={e => { setPurgeBatchName(e.target.value); setPurgePreviewCount(null); }}
                        placeholder="e.g. MORBI, Leads Batch, or leave empty"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                      <p className="text-[11px] text-slate-400 mt-1">Leave blank to match by time range only.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Imported In Last
                        </label>
                        <select
                          value={purgeHours}
                          onChange={e => { setPurgeHours(e.target.value); setPurgePreviewCount(null); }}
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        >
                          <option value="2">Last 2 Hours</option>
                          <option value="6">Last 6 Hours</option>
                          <option value="12">Last 12 Hours</option>
                          <option value="24">Last 24 Hours</option>
                          <option value="48">Last 48 Hours</option>
                          <option value="168">Last 7 Days</option>
                          <option value="0">All Time (Requires Batch Name)</option>
                        </select>
                      </div>

                      <div className="flex items-center pt-5">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={purgeIncludeNull}
                            onChange={e => { setPurgeIncludeNull(e.target.checked); setPurgePreviewCount(null); }}
                            className="h-4 w-4 rounded text-rose-600 focus:ring-rose-500 border-slate-300 cursor-pointer"
                          />
                          <span className="font-semibold text-slate-700 text-[11px]">
                            Include untagged / null batch leads
                          </span>
                        </label>
                      </div>
                    </div>
                  </>
                )}

                {/* Scan / Preview Button */}
                <button
                  type="button"
                  onClick={handlePreviewPurge}
                  disabled={purgePreviewLoading}
                  className={`w-full py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                    purgeAllLeads
                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  }`}
                >
                  <Search size={14} className={purgePreviewLoading ? 'animate-spin text-rose-600' : ''} />
                  <span>
                    {purgePreviewLoading
                      ? 'Scanning Database...'
                      : purgeAllLeads
                      ? 'Scan & Count ALL Leads in System'
                      : 'Scan & Preview Matching Leads'}
                  </span>
                </button>

                {/* Preview Results Box */}
                {purgePreviewCount !== null && (
                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">
                        {purgeAllLeads ? 'Total Leads in System:' : 'Matches Found:'}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-lg font-black text-xs ${purgePreviewCount > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-600'}`}>
                        {purgePreviewCount} leads
                      </span>
                    </div>

                    {purgeSampleLeads.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-slate-200/60">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sample Leads:</span>
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {purgeSampleLeads.map(l => (
                            <div key={l.id} className="text-[11px] bg-white p-2 rounded-lg border border-slate-100 flex justify-between">
                              <span className="font-semibold text-slate-800">{l.clientName || 'Lead'} ({l.vehicleNo || l.clientPhone || 'No ID'})</span>
                              <span className="text-slate-400 text-[10px]">{l.importName || 'Untagged'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Confirmation input when purging ALL leads */}
                    {purgeAllLeads && purgePreviewCount > 0 && (
                      <div className="pt-2 border-t border-rose-200 space-y-1.5">
                        <label className="text-[11px] font-bold text-rose-800 block">
                          Type <span className="font-black underline">DELETE ALL</span> to confirm purge:
                        </label>
                        <input
                          type="text"
                          value={purgeConfirmText}
                          onChange={e => setPurgeConfirmText(e.target.value)}
                          placeholder="Type DELETE ALL"
                          className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-bold text-rose-700 placeholder:text-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => { setPurgeModalOpen(false); setPurgeConfirmText(''); }}
                  disabled={purgeIsExecuting}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  Close
                </button>
                {purgePreviewCount !== null && purgePreviewCount > 0 && (
                  <button
                    type="button"
                    onClick={handleExecutePurge}
                    disabled={purgeIsExecuting || (purgeAllLeads && purgeConfirmText.trim().toUpperCase() !== 'DELETE ALL')}
                    className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-md cursor-pointer"
                  >
                    {purgeIsExecuting ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Purging {purgePreviewCount} Leads...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 size={14} />
                        <span>Permanently Purge {purgePreviewCount} Leads</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
