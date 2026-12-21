import { NextResponse } from 'next/server'
import { FileError } from '@/lib/private-files'

/** FileError messages are meant for the user; anything else is a server fault. */
export function formFailure(what: string, e: unknown) {
  if (e instanceof FileError) return NextResponse.json({ error: e.message }, { status: e.status })
  console.error(`Forms ${what} error:`, e)
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}
