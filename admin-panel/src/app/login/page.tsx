"use client"
import React, { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { Mail, KeyRound, ArrowRight, ArrowLeft, AlertCircle } from 'lucide-react'

const RESEND_SECONDS = 60

async function postJson(url: string, body: object) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

// Same email OTP login as the phone app (staff-otp → verify-otp → Supabase session).
export default function LoginPage() {
  const [step, setStep] = useState<'email' | 'otp'>('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [timer, setTimer] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Skip the login page only when there is a real session. A saved profile alone is
  // not enough: after a session expires it would bounce people back to "/" forever.
  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data: { session } }) => { if (session) window.location.replace('/') })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (timer <= 0) return
    const t = setTimeout(() => setTimer(timer - 1), 1000)
    return () => clearTimeout(t)
  }, [timer])

  const sendOtp = async () => {
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      await postJson('/api/v1/auth/staff-otp', { email: email.trim() })
      setOtp('')
      setTimer(RESEND_SECONDS)
      setStep('otp')
    } catch (err: any) {
      setError(err.message || 'Could not send the OTP')
    } finally {
      setLoading(false)
    }
  }

  const verifyOtp = async () => {
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      const data = await postJson('/api/v1/auth/verify-otp', { email: email.trim(), otp })
      if (!data.tokenHash) throw new Error('Login could not be completed. Please request a new OTP.')

      // Drop the previous person's saved profile before the new session starts
      try { localStorage.removeItem('toque_user_profile') } catch {}
      const { error: sessionError } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'magiclink' })
      if (sessionError) throw new Error('Login could not be completed. Please request a new OTP.')

      window.location.replace('/') // full load, so nothing from an older login stays on screen
    } catch (err: any) {
      setError(err.message || 'Failed to login')
      setLoading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (step === 'email') sendOtp()
    else verifyOtp()
  }

  const inputClass = "appearance-none block w-full pl-10 px-3 py-2 border border-gray-200 rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all text-gray-900 font-medium"

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <img src="/logo.png?v=3" alt="Torque Auto Advisor" className="h-24 w-auto object-contain" />
        </div>
        <h2 className="mt-6 text-center text-3xl font-extrabold text-brand-dark">
          Management Portal
        </h2>
        <p className="mt-2 text-center text-sm text-gray-600">
          Torque Auto Advisor Management
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-sm border border-gray-100 rounded-2xl sm:px-10">
          <form className="space-y-6" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="bg-red-50 border border-red-100 text-red-600 px-4 py-3 rounded-xl flex items-center gap-3 text-sm">
                <AlertCircle size={18} className="shrink-0" />
                {error}
              </div>
            )}

            {step === 'email' ? (
              <div>
                <label htmlFor="email" className="block text-sm font-semibold text-gray-700">
                  Email address
                </label>
                <div className="mt-1 relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Mail size={18} />
                  </div>
                  <input
                    key="email"
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`${inputClass} sm:text-sm`}
                    placeholder="Enter registered email"
                    suppressHydrationWarning
                  />
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-4 text-sm text-gray-600">
                  Enter the 6-digit OTP sent for <span className="font-semibold text-gray-900 break-all">{email.trim()}</span>
                </p>
                <label htmlFor="otp" className="block text-sm font-semibold text-gray-700">
                  OTP code
                </label>
                <div className="mt-1 relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <KeyRound size={18} />
                  </div>
                  <input
                    key="otp"
                    id="otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className={`${inputClass} text-lg tracking-[0.4em]`}
                    placeholder="••••••"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (step === 'otp' && otp.length !== 6)}
              className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-xl shadow-md shadow-red-200 text-sm font-bold text-white bg-brand-primary hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-primary transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              suppressHydrationWarning
            >
              {step === 'email'
                ? (loading ? 'Sending OTP...' : 'Get OTP Code')
                : (loading ? 'Please wait...' : 'Verify & Login')}
              {!loading && <ArrowRight size={18} />}
            </button>

            {step === 'otp' && (
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => { setStep('email'); setOtp(''); setError(null) }}
                  disabled={loading}
                  className="flex items-center gap-1 font-semibold text-gray-500 hover:text-gray-700"
                >
                  <ArrowLeft size={16} /> Change email
                </button>
                {timer > 0 ? (
                  <span className="text-gray-500">Resend OTP in {timer}s</span>
                ) : (
                  <button
                    type="button"
                    onClick={sendOtp}
                    disabled={loading}
                    className="font-semibold text-brand-primary hover:text-red-700"
                  >
                    Resend OTP
                  </button>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  )
}
