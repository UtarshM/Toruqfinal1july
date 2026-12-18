"use client"
import React, { useEffect, useState } from 'react'
import { Loader2, Lock, AlertCircle } from 'lucide-react'
import AdminLayout from '@/components/layout/AdminLayout'
import { fetchApi } from '@/lib/api'
import BannerEditorCard from '@/components/home-banners/BannerEditorCard'
import type { Banner } from '@/components/home-banners/types'

export default function HomeBannersPage() {
  const [items, setItems] = useState<Banner[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchApi('/api/v1/home/banners?all=1')
      .then((data) => {
        if (cancelled) return
        setCanEdit(!!data?.canEdit)
        setItems(Array.isArray(data?.items) ? data.items : [])
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load banners')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Home Banners</h1>
          <p className="mt-1 text-sm text-gray-500">
            These slides appear at the top of the mobile Home screen for all staff.
          </p>
        </div>

        {loading ? (
          <div className="p-20 text-center text-gray-500">
            <Loader2 className="mx-auto mb-2 animate-spin" /> Loading banners...
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={18} /> {error}
          </div>
        ) : !canEdit ? (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
            <Lock size={18} /> Only admins can edit home banners
          </div>
        ) : (
          <div className="space-y-6">
            {[...items]
              .sort((a, b) => a.slot - b.slot)
              .map((b) => (
                <BannerEditorCard
                  key={b.slot}
                  banner={b}
                  onSaved={(updated) => setItems((prev) => prev.map((x) => (x.slot === updated.slot ? updated : x)))}
                />
              ))}
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
