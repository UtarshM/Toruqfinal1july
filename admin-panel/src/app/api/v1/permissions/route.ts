import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { POLICY_APPROVE } from '@/lib/policy-reviewers'

export async function GET(req: NextRequest) {
  const { error } = await validateAuth(req, 'role.view')
  if (error) return error

  try {
    // Makes sure the permission exists, so no SQL has to be run by hand
    await prisma.permission.createMany({
      data: [{ name: POLICY_APPROVE, description: 'Check, approve, revert and issue policy forms of all staff' }],
      skipDuplicates: true,
    })
    const permissions = await prisma.permission.findMany({
      orderBy: { name: 'asc' }
    })
    return NextResponse.json(permissions)
  } catch (error) {
    console.error('Permissions GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
