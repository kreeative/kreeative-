// Jehre — Edge Function `studio-agent` (chantier 9): the « Agent » tab of the Studio.
// NOT DEPLOYED. It needs the secret ANTHROPIC_API_KEY, added by the owner in the project's settings (never written
// here, never asked for); until it is there every call answers { ok: false, code: 'disabled' } and the tab says
// « L'agent n'est pas encore activé. ».
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/studio-agent
//   headers: apikey: <publishable key>, Authorization: Bearer <her session>
//   body: { action: 'ping', site }                                   → { ok: true } (key present, caller allowed)
//         { action: 'ask', site, task, prompt, history, context }    → { ok: true, reply, ops }
//
// The caller must be allowed to edit or read the site (studio_role, migration 20261209150000_jeere_studio_collab.sql).
// At most 8 calls a minute and 150 a day per person (table studio_agent_calls). The model never writes anything: it
// may only PROPOSE operations of a closed list (the tool `propose_changes`, strict JSON schema below). Each one is
// checked here (its form, and that what it names is in the context the Studio sent), then again in the Studio
// against the document (app-react/src/lib/studio/agent.ts, checkOp), shown before → after, applied only on
// « Appliquer ». Deployed with verify_jwt = false (the publishable key is not a JWT): the session is checked here.
import Anthropic from 'npm:@anthropic-ai/sdk';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = 'claude-opus-5-5';
const PER_MINUTE = 8, PER_DAY = 150, MAX_OPS = 30;

type Obj = Record<string, unknown>;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const SVC = { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json' };

/* ------------------------------------------------------------ the operations (the same list as agent.ts) */
const SECTIONS = ['heroCenter', 'heroSplit', 'heroImage', 'featured', 'prestations', 'testimonials', 'faq', 'gallery', 'contact', 'newsletter', 'footer', 'promoBand', 'about', 'numbers'];
const STYLE_KEYS = ['color', 'fill', 'size', 'weight', 'textAlign', 'line', 'letter', 'padT', 'padR', 'padB', 'padL', 'gap', 'radius', 'opacity'];
const obj = (props: Obj) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const S = { type: 'string' };
const OP_SCHEMA = {
  anyOf: [
    obj({ op: { type: 'string', enum: ['set_text'] }, node: S, text: S }),
    obj({ op: { type: 'string', enum: ['set_style'] }, node: S, bp: { type: 'string', enum: ['base', 'tablet', 'phone'] }, key: { type: 'string', enum: STYLE_KEYS }, value: S }),
    obj({ op: { type: 'string', enum: ['set_alt'] }, node: S, alt: S }),
    obj({ op: { type: 'string', enum: ['set_label'] }, node: S, label: S }),
    obj({ op: { type: 'string', enum: ['insert_section'] }, section: { type: 'string', enum: SECTIONS }, after: S, texts: { type: 'array', items: S } }),
    obj({ op: { type: 'string', enum: ['set_seo'] }, page: S, title: S, description: S }),
    obj({ op: { type: 'string', enum: ['add_cms_item'] }, collection: S, values: { type: 'array', items: obj({ field: S, value: S }) } }),
  ],
};
const TOOL = {
  name: 'propose_changes',
  description: 'Propose changes to the site being edited. Nothing is applied: the owner sees each change (before → after) and accepts or refuses all of them. Use only node, page and collection ids from the context. Call it at most once per answer, only when the request asks for a change.',
  strict: true,
  input_schema: obj({ summary: S, ops: { type: 'array', items: OP_SCHEMA } }),
};
const SYSTEM = `You are the assistant inside Jehre Studio, the site builder of Jehre (online stores for West African French-speaking women entrepreneurs). The user is the founder or her team, editing one page of a client's site.
Always answer in French, short and simple (two or three sentences), no jargon, never name any technical provider.
You never change the site yourself. When the user asks for a change, call propose_changes with the smallest list of operations that does it, and say in one sentence what you propose. When she only asks a question, just answer.
Rules for operations:
- Use only ids that appear in the context (nodes, pages, collections). Never invent an id.
- set_text: only on nodes of type "text". Keep the meaning; « plus court » means at most half as long; translations keep names and prices.
- insert_section: pick the closest section of the list; "after" is the id of a node of the page after which it goes, or "" for the end of the page; "texts" fills the section's texts in reading order (title first), in French unless asked otherwise.
- set_seo: title at most 60 characters, description at most 155, for the page in the context.
- add_cms_item: values use field ids of that collection; always give "title"; values are plain text (numbers as digits, booleans as "true"/"false", dates as YYYY-MM-DD).
- set_alt / set_label / set_style (color as #RRGGBB, text contrast at least 4.5:1) fix the accessibility warnings listed in the context.
- At most ${MAX_OPS} operations.`;

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
/** Each operation checked: its form, and that what it names is in the context. */
function checkOps(raw: unknown, ctx: Obj): Obj[] {
  const nodes = new Map(((ctx.nodes as Obj[] | undefined) ?? []).map((n) => [String(n.id), n]));
  const pages = new Set(((ctx.pages as Obj[] | undefined) ?? []).map((p) => String(p.id)));
  const colls = new Map(((ctx.collections as Obj[] | undefined) ?? []).map((c) => [String(c.id), new Set(((c.fields as Obj[] | undefined) ?? []).map((f) => String(f.id)))]));
  const out: Obj[] = [];
  for (const o of (Array.isArray(raw) ? raw : []).slice(0, MAX_OPS) as Obj[]) {
    if (!o || typeof o !== 'object') continue;
    const n = typeof o.node === 'string' ? nodes.get(o.node) : undefined;
    switch (o.op) {
      case 'set_text': if (n && n.type === 'text' && str(o.text, 2000)) out.push({ op: o.op, node: o.node, text: o.text }); break;
      case 'set_alt': if (n && n.type === 'image' && str(o.alt, 300)) out.push({ op: o.op, node: o.node, alt: o.alt }); break;
      case 'set_label': if (n && str(o.label, 200)) out.push({ op: o.op, node: o.node, label: o.label }); break;
      case 'set_style': if (n && ['base', 'tablet', 'phone'].includes(String(o.bp)) && STYLE_KEYS.includes(String(o.key)) && str(o.value, 20)) out.push({ op: o.op, node: o.node, bp: o.bp, key: o.key, value: o.value }); break;
      case 'insert_section': if (SECTIONS.includes(String(o.section)) && typeof o.after === 'string' && (!o.after || nodes.has(o.after)) && Array.isArray(o.texts)) out.push({ op: o.op, section: o.section, after: o.after, texts: (o.texts as unknown[]).filter((t) => str(t, 600)).slice(0, 20) }); break;
      case 'set_seo': if (typeof o.page === 'string' && pages.has(o.page) && str(o.title, 70) && str(o.description, 170)) out.push({ op: o.op, page: o.page, title: o.title, description: o.description }); break;
      case 'add_cms_item': {
        const f = typeof o.collection === 'string' ? colls.get(o.collection) : undefined;
        const values = Array.isArray(o.values) ? (o.values as Obj[]).filter((v) => v && f?.has(String(v.field)) && typeof v.value === 'string' && v.value.length <= 2000).map((v) => ({ field: v.field, value: v.value })) : [];
        if (f && values.some((v) => v.field === 'title')) out.push({ op: o.op, collection: o.collection, values });
        break;
      }
    }
  }
  return out;
}

/** Her role on the site, read with her own session (null: not allowed, or not signed in). */
async function roleOf(auth: string, site: string): Promise<string | null> {
  if (!/^Bearer\s+\S+/.test(auth) || !/^[0-9a-f-]{36}$/i.test(site)) return null;
  const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/studio_role', { method: 'POST', headers: { apikey: PUBLISHABLE, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_site: site }) }).catch(() => null);
  if (!r?.ok) return null;
  const v = await r.json().catch(() => null);
  return typeof v === 'string' ? v : null;
}
async function userOf(auth: string): Promise<string | null> {
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } }).catch(() => null);
  const u = r?.ok ? await r.json().catch(() => null) as Obj | null : null;
  return typeof u?.id === 'string' ? u.id : null;
}
/** At most PER_MINUTE calls a minute and PER_DAY a day per person; this one counted. */
async function allowed(uid: string, site: string): Promise<boolean> {
  const count = async (since: string) => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/studio_agent_calls?select=id&user_id=eq.${uid}&at=gte.${encodeURIComponent(since)}`, { method: 'HEAD', headers: { ...SVC, Prefer: 'count=exact' } }).catch(() => null);
    return Number(r?.headers.get('content-range')?.split('/')[1] ?? 'NaN');
  };
  const [m, d] = await Promise.all([count(new Date(Date.now() - 60e3).toISOString()), count(new Date(Date.now() - 86400e3).toISOString())]);
  if (!Number.isFinite(m) || !Number.isFinite(d) || m >= PER_MINUTE || d >= PER_DAY) return false;
  await fetch(SUPABASE_URL + '/rest/v1/studio_agent_calls', { method: 'POST', headers: SVC, body: JSON.stringify({ user_id: uid, site_id: site }) }).catch(() => null);
  return true;
}

const TASK: Record<string, string> = {
  ask: 'Question or request.', section: 'Generate a section for this page with insert_section.', rewrite: 'Rewrite the selected text(s) with set_text.',
  seo: 'Suggest the SEO title and description of this page with set_seo.', cms: 'Fill the collection with add_cms_item.', a11y: 'Fix the accessibility warnings of the context.',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'error' }, 405);
  const b = await req.json().catch(() => ({})) as Obj;
  if (!KEY || !SECRET) return json({ ok: false, code: 'disabled' });
  const auth = req.headers.get('authorization') ?? '';
  const site = String(b.site ?? '');
  const role = await roleOf(auth, site);
  if (!role) return json({ ok: false, code: 'denied' }, 403);
  if (b.action === 'ping') return json({ ok: true });
  if (b.action !== 'ask' || !str(b.prompt, 4000) || !b.context || typeof b.context !== 'object') return json({ ok: false, code: 'error' }, 400);
  const uid = await userOf(auth);
  if (!uid || !(await allowed(uid, site))) return json({ ok: false, code: 'rate' }, 429);

  const ctx = b.context as Obj;
  const history = (Array.isArray(b.history) ? b.history : []).slice(-8)
    .filter((t: Obj) => (t?.role === 'user' || t?.role === 'assistant') && str(t.text, 2000))
    .map((t: Obj) => ({ role: t.role as 'user' | 'assistant', content: String(t.text) }));
  // the conversation must start with her and alternate
  while (history.length && history[0]!.role !== 'user') history.shift();
  const merged: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const t of history) { const last = merged[merged.length - 1]; if (last && last.role === t.role) last.content += '\n' + t.content; else merged.push({ ...t }); }
  if (merged.length && merged[merged.length - 1]!.role === 'user') merged.pop();
  const ask = `Task: ${TASK[String(b.task)] ?? TASK.ask}\n\nContext (JSON):\n${JSON.stringify(ctx).slice(0, 120000)}\n\nRequest:\n${String(b.prompt)}`;

  const client = new Anthropic({ apiKey: KEY });
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      tools: [TOOL],
      tool_choice: { type: 'auto' },
      messages: [...merged, { role: 'user', content: ask }],
    } as Parameters<typeof client.beta.messages.create>[0]) as unknown as { stop_reason: string; content: { type: string; text?: string; name?: string; input?: Obj }[] };
    if (res.stop_reason === 'refusal') return json({ ok: true, reply: 'Je ne peux pas aider pour cette demande.', ops: [] });
    const text = res.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n').trim();
    const call = res.content.find((c) => c.type === 'tool_use' && c.name === 'propose_changes');
    const ops = call ? checkOps(call.input?.ops, ctx) : [];
    const summary = typeof call?.input?.summary === 'string' ? call.input.summary : '';
    return json({ ok: true, reply: (text || summary).slice(0, 4000), ops });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return json({ ok: false, code: 'disabled' });
    if (e instanceof Anthropic.RateLimitError) return json({ ok: false, code: 'rate' }, 429);
    if (e instanceof Anthropic.APIError) return json({ ok: false, code: 'error' }, 502);
    return json({ ok: false, code: 'error' }, 500);
  }
});
