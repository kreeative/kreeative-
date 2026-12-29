'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { currentUser, emailVerified, hasPassword } from '@/lib/auth';
import { signOut } from '@/lib/account';
import { listStores } from '@/lib/stores';
import { loadProfile, type Profile } from '@/lib/crea';

/* What every page of Jehre Créa needs: who is logged in (the same Jehre account), her creative details, and whether
   she also has a store (then the menu offers « Aller sur Jehre », never more: the two spaces stay apart). */
interface CreaState {
  user: User;
  firstName: string;
  profile: Profile | null;
  setProfile: (p: Profile) => void;
  hasStore: boolean;
  logout: () => Promise<void>;
}
const Ctx = createContext<CreaState | null>(null);
export function useCrea(): CreaState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCrea must be used inside <CreaProvider>');
  return v;
}

function loginUrl(): string {
  const here = window.location.pathname + window.location.search;
  return `/compte/?retour=${encodeURIComponent(here)}#connexion`;
}

export function CreaProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasStore, setHasStore] = useState(false);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const u = await currentUser();
    if (!u) { window.location.replace(loginUrl()); return; }
    // as everywhere on Jehre: a verified e-mail and a password, else the account page asks for them first
    if (!emailVerified(u) || !hasPassword(u)) { window.location.replace(`/compte/?retour=${encodeURIComponent(window.location.pathname)}`); return; }
    const [p, stores] = await Promise.all([loadProfile(), listStores(u.id).catch(() => [])]);
    setUser(u); setProfile(p); setHasStore(stores.length > 0); setReady(true);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const value = useMemo<CreaState | null>(() => (user ? {
    user,
    firstName: String((user.user_metadata as { first_name?: unknown } | undefined)?.first_name ?? '') || profile?.name || '',
    profile, setProfile, hasStore,
    logout: async () => { await signOut(); window.location.assign('/compte/#connexion'); },
  } : null), [user, profile, hasStore]);

  if (!ready || !value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
