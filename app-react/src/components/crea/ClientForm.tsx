'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { deleteClient, saveClient, type Client } from '@/lib/crea';

/* Her clients: a name, a company, a WhatsApp, an e-mail. Added here or straight from a new quote. */
export function ClientForm({ start, onSaved, onClose, onDelete }: { start: Partial<Client>; onSaved: (c: Client) => void; onClose: () => void; onDelete?: () => void }) {
  const [c, setC] = useState<Partial<Client>>(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const set = (k: keyof Client) => (e: { target: { value: string } }) => setC((x) => ({ ...x, [k]: e.target.value }));
  async function save() {
    const e: Record<string, string> = {};
    if (!c.name?.trim()) e.name = 'Écrivez son nom.';
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim())) e.email = 'Cette adresse e-mail n’est pas complète.';
    if (c.whatsapp && c.whatsapp.replace(/\D/g, '').length < 8) e.whatsapp = 'Écrivez le numéro complet, avec l’indicatif.';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    const r = await saveClient({ ...c, name: c.name!.trim() });
    setBusy(false);
    if (r.ok && r.client) onSaved(r.client); else setMsg(r.message ?? 'Le client n’a pas pu être enregistré.');
  }
  return (
    <Sheet title={start.id ? 'Modifier le client' : 'Nouveau client'} onClose={onClose}>
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="Nom" value={c.name ?? ''} onChange={set('name')} maxLength={120} error={err.name} autoFocus />
        <Field label="Entreprise" optional value={c.company ?? ''} onChange={set('company')} maxLength={120} />
        <Field label="WhatsApp" optional type="tel" value={c.whatsapp ?? ''} onChange={set('whatsapp')} maxLength={30} error={err.whatsapp} placeholder="+225 07 07 12 34 56" />
        <Field label="E-mail" optional type="email" value={c.email ?? ''} onChange={set('email')} maxLength={120} error={err.email} />
        <TextArea label="Note" optional rows={3} maxLength={1000} value={c.note ?? ''} onChange={set('note')} />
        {msg ? <Notice tone="error">{msg}</Notice> : null}
        <Button block busy={busy} onClick={() => void save()}>Enregistrer</Button>
        {start.id && onDelete ? <Button block variant="quiet" icon="trash" onClick={async () => { if (start.id && await deleteClient(start.id)) onDelete(); else setMsg('Ce client n’a pas pu être supprimé.'); }}>Supprimer ce client</Button> : null}
      </div>
    </Sheet>
  );
}

