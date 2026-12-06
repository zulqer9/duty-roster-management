import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getAdminSession,
  isLocalTestMode,
  signTestAdminCookie,
  TEST_SESSION_COOKIE,
} from '@/lib/auth';
import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase/server';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function GET() {
  const session = await getAdminSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    admin: session ? { email: session.email, role: session.role } : null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email and password required.' }, { status: 400 });
    }

    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (error || !data.user) {
        return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
      }
      const { data: profile } = await supabase
        .from('admin_profiles')
        .select('user_id, email, role')
        .eq('user_id', data.user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (!profile) {
        await supabase.auth.signOut();
        return NextResponse.json({ error: 'Account is not authorized as Admin.' }, { status: 403 });
      }

      return NextResponse.json({
        authenticated: true,
        admin: { email: profile.email, role: 'admin' },
      });
    }

    if (isLocalTestMode()) {
      const expected = process.env.ROSTER_ADMIN_TEST_SECRET;
      if (!expected || parsed.data.password !== expected) {
        return NextResponse.json({ error: 'Invalid admin credentials.' }, { status: 401 });
      }
      const token = signTestAdminCookie(parsed.data.email);
      const res = NextResponse.json({
        authenticated: true,
        admin: { email: parsed.data.email, role: 'admin' },
      });
      res.cookies.set(TEST_SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: false,
      });
      return res;
    }

    return NextResponse.json(
      { error: 'Authentication provider is not configured.' },
      { status: 503 }
    );
  } catch {
    return NextResponse.json({ error: 'Login failed.' }, { status: 400 });
  }
}

export async function DELETE() {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(TEST_SESSION_COOKIE);
  return res;
}
