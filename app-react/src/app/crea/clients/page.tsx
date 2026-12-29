'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { CreaEmpty, CreaHead } from '@/components/crea/CreaShell';
import { ClientForm } from '@/components/crea/ClientForm';
import { listClients, type Client } from '@/lib/crea';
import styles from '../crea-pages.module.css';

export default function ClientsPage() {
  const [list, setList] = useState<Client[] | null>(null);
  const [open, setOpen] = useState<Partial<Client> | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { void listClients().then(setList); }, []);
  return (
    <>
      <CreaHead title="Clients" sub="Les personnes et les marques à qui vous envoyez vos devis." action={<Button icon="userAdd" onClick={() => setOpen({})}>Nouveau client</Button>} />
      {notice ? <div style={{ marginBottom: 16 }}><Notice tone="ok">{notice}</Notice></div> : null}
      {list && list.length ? (
        <ul className={styles.clients}>
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" className={styles.client} onClick={() => setOpen(c)}>
                <b>{c.name}</b>
                <span>{[c.company, c.whatsapp, c.email].filter(Boolean).join(' · ') || 'Pas de coordonnées'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : list ? (
        <CreaEmpty icon="users" title="Pas encore de client" action={<Button icon="userAdd" onClick={() => setOpen({})}>Ajouter un client</Button>}>
          Ajoutez-les ici, ou directement en créant un devis.
        </CreaEmpty>
      ) : <p className={styles.none}>Chargement…</p>}
      {open ? (
        <ClientForm start={open} onClose={() => setOpen(null)}
          onSaved={(c) => { setList((l) => (l ?? []).some((x) => x.id === c.id) ? (l ?? []).map((x) => (x.id === c.id ? c : x)) : [c, ...(l ?? [])]); setOpen(null); setNotice(`${c.name} est enregistré.`); }}
          onDelete={() => { const id = open.id; setList((l) => (l ?? []).filter((x) => x.id !== id)); setOpen(null); setNotice('Le client est supprimé. Ses devis restent.'); }} />
      ) : null}
    </>
  );
}
