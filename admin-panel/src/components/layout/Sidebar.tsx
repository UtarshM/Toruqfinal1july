"use client"
import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const MENU_GROUPS = [
  {
    label: 'OVERVIEW',
    items: [
      { name: 'Dashboard', href: '/' },
      { name: 'Reports', href: '/reports' },
    ]
  },
  {
    label: 'SALES',
    items: [
      { name: 'List', href: '/leads' },
      { name: 'Import List', href: '/data/import' },
      { name: 'Imported Spreadsheets', href: '/data/sheets' },
      { name: 'CRM', href: '/crm' },
      { name: 'Rate Calculator', href: '/rate-calculator' },
      { name: 'Quotation Guide', href: '/quotation-guide' },
      { name: 'Quotation Relationship', href: '/settings/rates' },
      { name: 'Policies PDF', href: '/policies' },
      { name: 'Renewals', href: '/renewals' },
      { name: 'Follow-ups', href: '/follow-ups' },
      { name: 'Trashed List', href: '/leads/trash' },
    ]
  },
  {
    label: 'OPERATIONS',
    items: [
      { name: 'Loan Inquiries', href: '/loans/inquiries' },
      { name: 'Loans', href: '/loans' },
      { name: 'Claims', href: '/claims' },
      { name: 'RTO Work', href: '/rto' },
      { name: 'Fitness', href: '/fitness' },
      { name: 'Forms', href: '/forms' },
    ]
  },
  {
    label: 'MANAGEMENT',
    items: [
      { name: 'Policies To Be Done', href: '/manager/documents' },
      { name: 'Policy Check', href: '/manager/policy-check' },
      { name: 'Users', href: '/users' },
      { name: 'Onboarding Approvals', href: '/users/onboarding' },
      { name: 'Roles & Permissions', href: '/roles' },
      { name: 'Data Approvals', href: '/data' },
      { name: 'Hisab', href: '/daily-accounts' },
      { name: 'Hisab Categories', href: '/settings/hisab-categories' },
      { name: 'Finance', href: '/finance' },
      { name: 'Cheques', href: '/cheques' },
      { name: 'Credit', href: '/ughrani' },
      { name: 'HR', href: '/hr' },
      { name: 'Customer Responses', href: '/settings/responses' },
      { name: 'Form Customizer', href: '/settings/forms' },
      { name: 'Home Banners', href: '/settings/home-banners' },
      { name: 'Settings', href: '/settings' },
    ]
  }
]

export default function Sidebar() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [prevPathname, setPrevPathname] = useState(pathname)
  const { user, permissions } = useAuth()

  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setOpen(false)
  }

  const role = (user?.role?.name || (typeof user?.role === 'string' ? user.role : 'EXECUTIVE')).toUpperCase()
  const isSuperAdminEmail = user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isAdmin = role === 'SUPER ADMIN' || role === 'SUPER_ADMIN' || role.includes('SUPER') || isSuperAdminEmail
  const isHr = role.includes('HR')
  const isManager = role === 'MANAGER' || (role.includes('MANAGER') && !isHr)
  const isExecutive = !isAdmin && !isManager && !isHr

  // Menu items that open for anyone holding the access right (by role or given to them; lib/access.ts)
  const RIGHT_FOR: Record<string, string> = {
    'Hisab': 'hisab.view', 'Hisab Categories': 'hisab.categories', 'Cheques': 'cheques.all', 'Credit': 'credit.all', 'Finance': 'finance.view',
    'Reports': 'reports.view', 'Claims': 'claims.all', 'RTO Work': 'rto.all', 'Fitness': 'fitness.all',
    'Loans': 'loans.all', 'Import List': 'leads.import', 'Imported Spreadsheets': 'leads.import',
    'Quotation Relationship': 'rates.settings', 'Policies To Be Done': 'policy.approve', 'Users': 'staff.manage',
    'Onboarding Approvals': 'staff.manage', 'Data Approvals': 'data.approve', 'CRM': 'crm.all',
    'Policies PDF': 'leads.see_all', 'Renewals': 'leads.see_all', 'HR': 'hr.manage',
  }
  // Desks that only open with their right (the server refuses everyone else)
  const NEEDS_RIGHT = ['Claims', 'RTO Work', 'Fitness', 'Loans']

  const filteredGroups = MENU_GROUPS.map(group => {
    let items = group.items

    // Hide Imported Spreadsheets for everyone except Admin and Super Admin
    if (!isAdmin) {
      items = items.filter(i => i.name !== 'Imported Spreadsheets')
    }

    // Quotation Relationship is admin-only configuration
    if (!isAdmin) {
      items = items.filter(i => i.name !== 'Quotation Relationship')
    }

    // Daily Accounts (Hisab) is private: Admin, Manager and Accountant only
    {
      const ru = String(role || '')
      const canHisab = isAdmin || ru === 'ADMIN' || (ru.includes('MANAGER') && !ru.includes('HR')) || ru.includes('ACCOUNT') || ru.includes('FINANCE')
      if (!canHisab) items = items.filter(i => i.name !== 'Hisab')
      // Categories: Admin and Manager (or the given right)
      const canCats = isAdmin || ru === 'ADMIN' || (ru.includes('MANAGER') && !ru.includes('HR'))
      if (!canCats) items = items.filter(i => i.name !== 'Hisab Categories')
    }

    // Roles & Permissions and Home Banners are strictly admin-only configuration
    if (!isAdmin) {
      items = items.filter(i => i.name !== 'Roles & Permissions' && i.name !== 'Home Banners')
    }

    if (isHr) {
      // HR manages Users, Onboarding Approvals, HR, Settings, plus Operations and Rate Calculator
      if (group.label === 'SALES') {
        items = items.filter(i => i.name === 'Rate Calculator' || i.name === 'Quotation Guide')
        if (items.length === 0) return null
      }
      if (group.label === 'OPERATIONS') {
        items = items.filter(i => ['Loans', 'Loan Inquiries', 'RTO Work', 'Forms'].includes(i.name))
      }
      if (group.label === 'OVERVIEW') {
        items = items.filter(i => i.name === 'Dashboard')
      }
      if (group.label === 'MANAGEMENT') {
        items = items.filter(i => ['Users', 'Onboarding Approvals', 'HR', 'Hisab', 'Settings'].includes(i.name))
      }
    } else if (isExecutive) {
      // Operations are accessible to all roles including executives
      if (group.label === 'MANAGEMENT') {
        items = items.filter(i => i.name === 'Settings' || i.name === 'Hisab' || i.name === 'HR' || i.name === 'Policies To Be Done')
      }
      if (group.label === 'OPERATIONS') {
        items = items.filter(i => ['Claims', 'Loans', 'Loan Inquiries', 'RTO Work', 'Forms'].includes(i.name))
      }
      items = items.filter(i => !['CRM', 'Reports', 'Import List', 'Import Leads', 'Renewals'].includes(i.name))
      if (!permissions.includes('policy.approve')) items = items.filter(i => i.name !== 'Policies To Be Done')
    } else if (isManager && !isAdmin) {
      // Role-based filtering for Managers - full operational & management access (no profit/grid/roles)
      if (group.label === 'OPERATIONS') {
        items = items.filter(i => ['Loans', 'Loan Inquiries', 'Claims', 'RTO Work', 'Fitness', 'Forms'].includes(i.name))
      }
      if (group.label === 'SALES') {
        items = items.filter(i => ['List', 'Leads', 'CRM', 'Rate Calculator', 'Quotation Guide', 'Policies PDF', 'Renewals', 'Follow-ups'].includes(i.name))
      }
      if (group.label === 'MANAGEMENT') {
        items = items.filter(i => [
          'Policies To Be Done',
          'Hisab Categories',
          'Onboarding Approvals',
          'Users',
          'Data Approvals',
          'Hisab',
          'Finance',
          'Cheques',
          'Credit',
          'HR',
          'Form Customizer',
          'Settings'
        ].includes(i.name))
      }
    }

    // Add items this person was given a right to, and drop desks they can't open
    if (!isAdmin) {
      const kept = new Set(items.map(i => i.name))
      items = group.items.filter(i => {
        // Admin, Manager and staff given "Approve policies" or "Policy Check"; the server refuses everyone else
        if (i.name === 'Policy Check') return !isHr && (isManager || role.includes('ADMIN') || permissions.includes('policy.approve') || permissions.includes('policy.check'))
        const right = RIGHT_FOR[i.name]
        const has = (!!right && permissions.includes(right)) || (i.name === 'Hisab' && permissions.includes('hisab.add'))
        if (NEEDS_RIGHT.includes(i.name) && isExecutive) return has
        return kept.has(i.name) || has
      })
    }

    return { ...group, items }
  }).filter(Boolean) as typeof MENU_GROUPS

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setOpen(true)}
        className="fixed top-4 left-4 z-50 p-2 bg-white rounded-xl shadow-md border border-gray-200 md:hidden"
        aria-label="Open menu"
      >
        <Menu size={22} />
      </button>

      {/* Overlay (mobile only) */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        w-64 bg-white border-r border-gray-200 flex flex-col h-screen fixed left-0 top-0 z-50
        transition-transform duration-200 ease-in-out
        ${open ? 'translate-x-0' : '-translate-x-full'}
        md:translate-x-0
      `}>
        <div className="p-6 pl-4 pr-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.png?v=3" alt="Torque Auto Advisor" className="h-16 w-auto -ml-1 object-contain" />
          </div>
          <button onClick={() => setOpen(false)} className="md:hidden p-1 hover:bg-gray-100 rounded-lg">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto custom-scrollbar space-y-5">
          {filteredGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">
                {group.label}
              </p>
              {group.items.map((item) => {
                const isActive = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all mb-0.5 ${
                      isActive 
                        ? 'bg-red-600 text-white shadow-lg shadow-red-200' 
                        : 'text-gray-600 hover:bg-gray-50 hover:text-red-600'
                    }`}
                  >
                    {item.name}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-100">
          <div className="px-4 py-3 mb-2">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Logged in as</p>
            <p className="text-xs font-bold text-gray-700 truncate">{user?.fullName || 'User'}</p>
            <p className="text-[10px] font-medium text-red-600 uppercase">{role}</p>
            {user?.isActive === false && (
              <span className="inline-block mt-2 px-2 py-0.5 bg-amber-50 text-amber-700 text-[9px] font-black uppercase tracking-wider border border-amber-200 rounded-lg animate-pulse">
                ⏳ Pending Approval
              </span>
            )}
          </div>
          <button 
            onClick={() => {
              if (typeof window !== 'undefined') {
                sessionStorage.setItem('torque_explicit_logout', 'true')
                try { localStorage.removeItem('toque_user_profile') } catch {}
              }
              supabase.auth.signOut().then(() => window.location.href = '/login')
            }}
            className="w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-all"
          >
            Logout
          </button>
        </div>
      </div>
    </>
  )
}
