import crypto from 'crypto';
import { cookies } from 'next/headers';
import { createSupabaseServerClient, isSupabaseConfigured } from './supabase/server';

export interface AdminSession {
  userId: string;
  email: string;
  role: 'admin';
}

const TEST_SESSION_COOKIE = 'roster_test_admin_session';

export function isLocalTestMode(): boolean {
  return !isSupabaseConfigured() && process.env.ROSTER_TEST_MODE === 'pglite';
}

function getTestSecret(): string {
  const secret = process.env.ROSTER_ADMIN_TEST_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('ROSTER_ADMIN_TEST_SECRET must be set (>= 16 chars) in local test mode.');
  }
  return secret;
}

export function signTestAdminCookie(email: string): string {
  const payload = JSON.stringify({
    userId: '00000000-0000-0000-0000-000000000001',
    email,
    role: 'admin',
    iat: Date.now(),
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTestSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyTestAdminCookie(token: string): AdminSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getTestSecret())
    .update(encoded)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (parsed.role === 'admin' && typeof parsed.email === 'string') {
      return { userId: parsed.userId, email: parsed.email, role: 'admin' };
    }
  } catch {
    return null;
  }
  return null;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;

      const { data: profile, error: profErr } = await supabase
        .from('admin_profiles')
        .select('user_id, email, role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (profErr || !profile) return null;
      return { userId: profile.user_id, email: profile.email, role: 'admin' };
    } catch {
      return null;
    }
  }

  if (isLocalTestMode()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(TEST_SESSION_COOKIE)?.value;
    if (!token) return null;
    return verifyTestAdminCookie(token);
  }

  return null;
}

export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    throw new UnauthorizedError('Admin authentication required.');
  }
  return session;
}

export class UnauthorizedError extends Error {
  status = 401;
}

export class ForbiddenError extends Error {
  status = 403;
}

export { TEST_SESSION_COOKIE };
