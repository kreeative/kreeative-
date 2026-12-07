'use client';

import { useCallback, useEffect, useState } from 'react';
import { listTemplates, type Template } from '@/lib/gallery';

/** Her templates (null while they load; error when the server did not answer). */
export function useTemplates(designerId: string): { list: Template[] | null; error: boolean; reload: () => void } {
  const [list, setList] = useState<Template[] | null>(null);
  const [error, setError] = useState(false);
  const reload = useCallback(() => { setError(false); void listTemplates(designerId).then((l) => { if (l) setList(l); else setError(true); }); }, [designerId]);
  useEffect(reload, [reload]);
  return { list, error, reload };
}
