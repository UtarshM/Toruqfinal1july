import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { withRights } from '@/lib/access'

export interface AuthContext {
  userId: string
  email: string
  name?: string
  fullName?: string
  role: string
  permissions: string[]
}

interface CachedAuthContext {
  context: AuthContext
  userProfile: any
  timestamp: number
}

// In-memory cache for validated tokens (60-second TTL to eliminate repeated auth roundtrips)
const authCache = new Map<string, CachedAuthContext>()
const AUTH_CACHE_TTL_MS = 60000

export function invalidateAuthCache(identifier?: string) {
  if (!identifier) {
    authCache.clear()
    return
  }
  if (authCache.has(identifier)) {
    authCache.delete(identifier)
    return
  }
  // Otherwise identifier is a userId, user email, or profile id - selectively invalidate matching entries
  for (const [key, val] of authCache.entries()) {
    if (
      val.context?.userId === identifier ||
      val.context?.email === identifier ||
      val.userProfile?.id === identifier ||
      val.userProfile?.email === identifier
    ) {
      authCache.delete(key)
    }
  }
}

/**
 * Validates the JWT token and optionally checks for a specific permission.
 * Merges role-level permissions WITH per-user extra permissions.
 * Uses an in-memory cache for 15s to avoid duplicate Supabase/DB roundtrips on parallel requests.
 */
export async function validateAuth(
  req: NextRequest, 
  requiredPermission?: string,
  allowInactive = false
): Promise<{ context?: AuthContext; userProfile?: any; error?: NextResponse }> {
  try {
    const authHeader = req.headers.get('Authorization')
    let token = ''
    if (authHeader) {
      token = authHeader.split(' ')[1]
    } else {
      const { searchParams } = new URL(req.url)
      token = searchParams.get('token') || ''
    }

    if (!token) {
      console.error('[auth-guard] Missing Authorization header or query token');
      return { error: NextResponse.json({ error: 'Missing authorization token' }, { status: 401 }) }
    }

    let context: AuthContext
    let profile: any

    const cached = authCache.get(token)
    const now = Date.now()

    if (cached && (now - cached.timestamp < AUTH_CACHE_TTL_MS)) {
      context = cached.context
      profile = cached.userProfile
    } else {
      let authUser: any = null
      let authError: any = null
      // Fast path: verify the JWT signature locally against the project's cached JWKS
      // (no network call per request for asymmetric signing keys).
      try {
        const { data: claimsData, error: claimsError } = await supabaseAdmin.auth.getClaims(token)
        const claims: any = claimsData?.claims
        if (!claimsError && claims?.sub) {
          authUser = { id: claims.sub, email: claims.email }
        } else {
          authError = claimsError
        }
      } catch (e) {
        authError = e
      }
      // Slow path: ask Supabase Auth directly (e.g. legacy HS256 tokens)
      if (!authUser) {
        const { data, error: userError } = await supabaseAdmin.auth.getUser(token)
        if (!userError && data?.user) authUser = data.user
        else authError = userError || authError
      }

      if (!authUser) {
        authCache.delete(token)
        console.error('[auth-guard] Supabase Auth Error:', authError?.message || 'No user found');
        return { error: NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 }) }
      }

      const user = authUser

      // Fetch user profile with role AND individual extra permissions
      profile = await prisma.user.findUnique({
        where: { id: user.id },
        include: {
          role: {
            include: { permissions: true }
          },
          permissions: true  // ← Individual extra permissions per user
        }
      })

      if (!profile && user.email) {
        profile = await prisma.user.findFirst({
          where: { email: { equals: user.email, mode: 'insensitive' } },
          include: {
            role: {
              include: { permissions: true }
            },
            permissions: true
          }
        })
      }

      if (!profile) {
        console.error('[auth-guard] User profile not found in Prisma for ID:', user.id, 'email:', user.email);
        return { error: NextResponse.json({ error: 'User profile not found' }, { status: 404 }) }
      }

      // Merge role permissions + individual extra permissions (deduplicated)
      const rolePermNames = profile.role?.permissions.map((p: any) => p.name) || []
      const extraPermNames = profile.permissions.map((p: any) => p.name) || []
      // Role rights and rights given to this person (see lib/access.ts) are added too
      const permissions = withRights(profile.role?.name, Array.from(new Set([...rolePermNames, ...extraPermNames])), extraPermNames)

      context = {
        userId: profile.id,
        email: profile.email,
        name: profile.fullName || profile.email,
        fullName: profile.fullName || profile.email,
        role: profile.role?.name || 'No Role',
        permissions
      }

      // Cache valid auth result
      authCache.set(token, {
        context,
        userProfile: profile,
        timestamp: now
      })

      // Periodic pruning if cache size grows
      if (authCache.size > 200) {
        for (const [k, v] of authCache.entries()) {
          if (now - v.timestamp > AUTH_CACHE_TTL_MS) {
            authCache.delete(k)
          }
        }
      }
    }

    // Inactive (pending / deactivated) accounts may only use routes that opt in
    // (auth/me and onboarding endpoints pass allowInactive = true).
    if (!allowInactive && profile && profile.isActive === false) {
      return { error: NextResponse.json({ error: 'Account is inactive. Please contact your administrator.' }, { status: 403 }) }
    }

    // Check for specific permission if required
    if (requiredPermission) {
      const roleUpper = (context.role || '').toUpperCase();
      const isSuperAdmin = roleUpper === 'SUPER ADMIN' || roleUpper === 'SUPER_ADMIN' || roleUpper.includes('SUPER') || context.email === 'torqueautoadvisor@gmail.com' || context.permissions.includes('*');
      if (isSuperAdmin) {
        return {
          context,
          userProfile: profile
        };
      }

      // HR Manager has full authority to manage users (users.*) and HR records (hr.*)
      const isHr = roleUpper.includes('HR');
      if (isHr && (requiredPermission.startsWith('user.') || requiredPermission.startsWith('users.') || requiredPermission.startsWith('hr.'))) {
        return {
          context,
          userProfile: profile
        };
      }

      // Manager has full operational authority (Salary/Accounts, Data Corrections, Renewals, Sales, Docs, Fitness, Claims, HR)
      // Strictly excludes Roles/Permissions and Profit/Margin Grid configuration
      const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !isHr);
      const managerAllowedPrefixes = [
        'accounts.',
        'data.',
        'hr.',
        'user.',
        'users.',
        'fitness.',
        'claims.',
        'claim.',
        'loan.',
        'rto.',
        'lead.',
        'leads.',
        'policy.',
        'policies.',
        'sops.',
      ];
      if (
        isManager &&
        (managerAllowedPrefixes.some((p) => requiredPermission.startsWith(p)) ||
          requiredPermission === 'quotation.generate_pdf')
      ) {
        return {
          context,
          userProfile: profile
        };
      }

      let hasPermission = context.permissions.includes(requiredPermission);
      
      // Self-healing fallback for singular vs plural mismatches
      if (!hasPermission) {
        const prefixes = [
          ['leads.', 'lead.'],
          ['quotations.', 'quotation.'],
          ['roles.', 'role.'],
          ['users.', 'user.'],
          ['settings.', 'setting.'],
          ['permissions.', 'permission.'],
          ['policies.', 'policy.']
        ];
        for (const [plural, singular] of prefixes) {
          if (requiredPermission.startsWith(plural)) {
            const alternative = requiredPermission.replace(plural, singular);
            if (context.permissions.includes(alternative)) {
              hasPermission = true;
              break;
            }
          } else if (requiredPermission.startsWith(singular)) {
            const alternative = requiredPermission.replace(singular, plural);
            if (context.permissions.includes(alternative)) {
              hasPermission = true;
              break;
            }
          }
        }
      }

      // Fallback: If user has lead.view permission, allow policy.view as well
      if (!hasPermission && (requiredPermission === 'policy.view' || requiredPermission === 'policies.view')) {
        if (context.permissions.includes('lead.view') || context.permissions.includes('leads.view')) {
          hasPermission = true;
        }
      }

      if (!hasPermission) {
        return { error: NextResponse.json({ error: `Missing required permission: ${requiredPermission}` }, { status: 403 }) }
      }
    }

    return {
      context,
      userProfile: profile
    }
  } catch (error: any) {
    console.error('[auth-guard] CRITICAL ERROR:', error)
    return { 
      error: NextResponse.json({ 
        error: 'Internal Server Error during authorization',
        details: error?.message || 'Unknown error'
      }, { status: 500 }) 
    }
  }
}

