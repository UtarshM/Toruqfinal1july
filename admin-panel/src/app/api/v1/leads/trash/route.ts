import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { deleteLeadsWithCascade } from '@/lib/lead-delete-helper'

// GET: List trashed (soft-deleted) leads
export async function GET(req: NextRequest) {
  const { error } = await validateAuth(req, 'lead.view')
  if (error) return error

  try {
    const leads = await prisma.lead.findMany({
      where: {
        OR: [
          { status: 'Trashed' },
          { deletedAt: { not: null } }
        ]
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        assignee: { select: { fullName: true } }
      }
    }).catch(async () => {
      return prisma.lead.findMany({
        where: { status: 'Trashed' },
        orderBy: { updatedAt: 'desc' },
        include: { assignee: { select: { fullName: true } } }
      })
    })

    return NextResponse.json({ leads })
  } catch (error) {
    console.error('Trash GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

// POST: Restore leads from trash
export async function POST(req: NextRequest) {
  const { error } = await validateAuth(req, 'lead.edit')
  if (error) return error

  try {
    const body = await req.json()
    const ids: string[] = body.ids

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'ids array is required' }, { status: 400 })
    }

    // Restore in chunks of 500
    const CHUNK_SIZE = 500
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE)
      await prisma.lead.updateMany({
        where: { id: { in: chunk } },
        data: { deletedAt: null, deletedBy: null }
      }).catch(async () => {
        // Fallback if deletedBy column does not exist in schema
        await prisma.lead.updateMany({ where: { id: { in: chunk } }, data: { deletedAt: null } })
      })
      // Restore a sensible status instead of forcing everything to "New":
      // leads with a policy are Won, assigned leads go back to Assigned, others New.
      await prisma.$executeRawUnsafe(
        `UPDATE "leads" l SET status = CASE
           WHEN EXISTS (SELECT 1 FROM "policies" p WHERE p."leadId" = l.id) THEN 'Won'
           WHEN l."assignedTo" IS NOT NULL THEN 'Assigned'
           ELSE 'New' END
         WHERE l.id = ANY($1::uuid[]) AND l.status = 'Trashed'`,
        chunk
      )
    }

    return NextResponse.json({ success: true, count: ids.length })
  } catch (error: any) {
    console.error('Trash Restore Error:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}

// DELETE: Permanently delete leads from trash
export async function DELETE(req: NextRequest) {
  const { error } = await validateAuth(req, 'lead.delete')
  if (error) return error

  try {
    const body = await req.json()
    const ids: string[] = body.ids

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'ids array is required' }, { status: 400 })
    }

    const count = await deleteLeadsWithCascade(ids)

    return NextResponse.json({ success: true, count })
  } catch (error: any) {
    console.error('Trash Permanent DELETE Error:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
