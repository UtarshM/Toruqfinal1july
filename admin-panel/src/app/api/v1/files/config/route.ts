import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { maxUploadBytes } from '@/lib/private-files'

export const dynamic = 'force-dynamic'

/** Largest file the storage accepts, so screens can show the real limit. */
export async function GET(req: NextRequest) {
  const { error } = await validateAuth(req)
  if (error) return error
  try {
    return NextResponse.json({ maxMb: Math.floor((await maxUploadBytes()) / (1024 * 1024)) })
  } catch (e: any) {
    console.error('Files config error:', e)
    return NextResponse.json({ error: 'File storage is not available right now.' }, { status: 503 })
  }
}
