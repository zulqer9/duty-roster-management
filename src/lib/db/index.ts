import { isLocalTestMode } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { PgliteRosterRepository } from './pglite-repo';
import { RosterRepository } from './repository';
import { SupabaseRosterRepository } from './supabase-repo';

export function getRepository(): RosterRepository {
  if (isSupabaseConfigured()) {
    return new SupabaseRosterRepository();
  }
  if (isLocalTestMode()) {
    return new PgliteRosterRepository();
  }
  // TEMPORARY UI PREVIEW BYPASS: allow local/preview UI rendering without Supabase env vars.
  // To re-enable strict check later, delete the return below and uncomment the throw statement.
  return new PgliteRosterRepository();
  // throw new Error(
  //   'Database is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
  // );
}
