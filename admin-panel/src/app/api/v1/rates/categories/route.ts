import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization')
    if (authHeader) {
      await validateAuth(req).catch(() => null)
    }
  } catch {}

  try {
    const categories = await prisma.categoryDetail.findMany({
      where: { status: 1 },
      orderBy: { name: 'asc' }
    })
    return NextResponse.json(categories, {
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      }
    })
  } catch (err) {
    console.error('Categories GET error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const role = (context.role || '').toUpperCase().replace(/_/g, ' ')
  const isSuperAdminEmail = context.email?.toLowerCase() === 'torqueautoadvisor@gmail.com'
  if (role !== 'SUPER ADMIN' && role !== 'ADMIN' && !role.includes('SUPER') && !isSuperAdminEmail && !context?.permissions.includes('rates.settings')) {
    return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { name } = body

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Category name is required' }, { status: 400 })
    }

    const trimmedName = name.trim()

    // Check duplicate
    const existing = await prisma.categoryDetail.findUnique({
      where: { name: trimmedName }
    })

    if (existing) {
      if (existing.status !== 1) {
        // Reactivate
        const updated = await prisma.categoryDetail.update({
          where: { id: existing.id },
          data: { status: 1 }
        })
        return NextResponse.json(updated)
      }
      return NextResponse.json({ error: 'Category already exists' }, { status: 400 })
    }

    const category = await prisma.categoryDetail.create({
      data: { name: trimmedName, status: 1 }
    })

    return NextResponse.json(category)
  } catch (err) {
    console.error('Category POST error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
