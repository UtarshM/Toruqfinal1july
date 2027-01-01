const ADMIN_INBOX = 'myattar@yahoo.com'
const STAFF_INBOX = 'torqueotp@yahoo.com'
const TANGENT_INBOX = 'tangentcore2001@gmail.com'
const MAIN_ADMIN = 'torqueautoadvisor@gmail.com'

/**
 * Who receives a login OTP. Whoever can read it can log in as that person, so
 * Admin and Manager OTPs must never reach the staff inbox.
 * - Admin:   own email + admin inbox, CC Tangent
 * - Manager: own email + admin inbox only
 * - Staff:   own email + staff inbox, CC Tangent and admin inbox
 */
export function otpRecipients(email: string, roleName?: string | null): { to: string[]; cc: string[] } {
  const login = email.trim().toLowerCase()
  const role = (roleName || '').trim().toLowerCase()
  const to = (inbox: string) => Array.from(new Set([login, inbox]))

  if (login === MAIN_ADMIN || role === 'admin' || role === 'super admin') {
    return { to: to(ADMIN_INBOX), cc: [TANGENT_INBOX] }
  }
  if (role === 'manager') {
    return { to: to(ADMIN_INBOX), cc: [] }
  }
  return { to: to(STAFF_INBOX), cc: [TANGENT_INBOX, ADMIN_INBOX] }
}
