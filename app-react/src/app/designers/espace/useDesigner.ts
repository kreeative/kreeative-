'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentUser } from '@/lib/auth';
import { loadDesigner, type Designer } from '@/lib/gallery';

/** Who is here: no session (« out »), a Jehre account without a designer profile yet (« new »), or a designer. */
export type Who = { state: 'loading' } | { state: 'out' } | { state: 'error' } | { state: 'new'; userId: string; email: string } | { state: 'in'; userId: string; email: string; designer: Designer };

export function useDesigner(): [Who, () => void] {
  const [who, setWho] = useState<Who>({ state: 'loading' });
  const load = useCallback(() => {
    void (async () => {
      const user = await currentUser();
      if (!user) { setWho({ state: 'out' }); return; }
      const d = await loadDesigner(user.id);
      if (d === undefined) setWho({ state: 'error' });
      else if (!d) setWho({ state: 'new', userId: user.id, email: user.email ?? '' });
      else setWho({ state: 'in', userId: user.id, email: user.email ?? '', designer: d });
    })();
  }, []);
  useEffect(load, [load]);
  return [who, load];
}
