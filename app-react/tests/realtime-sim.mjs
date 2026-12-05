// A simulated live room (the Studio's realtime channel, chantier 9), for the browser tests: the page's own client
// opens its websocket as usual, and this file answers it as the realtime server would (join, presence, broadcast),
// between the browser contexts given the same hub. Nothing reaches the real service.
//   const hub = realtimeHub();  await simulateRealtime(ctx, hub);  hub.messages: what was broadcast
//   hub.off = true: every join is refused (the room cannot be joined: the Studio works alone)

export function realtimeHub() {
  const hub = { sockets: new Set(), presence: new Map(), messages: [], off: false, n: 0, drop: false, hold: false, queue: [] };
  // hold = true: what is broadcast waits (two people changing things at the same moment); release() delivers it
  hub.release = () => { hub.hold = false; const q = hub.queue.splice(0); q.forEach((f) => f()); };
  return hub;
}

const dec = new TextDecoder();
/** a broadcast sent by the page (binary, the client's « user broadcast push ») */
function readPush(buf) {
  const b = new Uint8Array(buf);
  if (b[0] !== 3) return null;
  const [jl, rl, tl, el, ml, enc] = [b[1], b[2], b[3], b[4], b[5], b[6]];
  let o = 7;
  const take = (n) => { const s = dec.decode(b.slice(o, o + n)); o += n; return s; };
  const joinRef = take(jl), ref = take(rl), topic = take(tl), event = take(el); take(ml);
  const rest = b.slice(o);
  return { joinRef, ref, topic, event, payload: enc === 1 ? JSON.parse(dec.decode(rest) || '{}') : null };
}

export async function simulateRealtime(ctx, hub) {
  await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    const me = { ws, topics: new Map(), id: ++hub.n };
    hub.sockets.add(me);
    const send = (m) => { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } };
    const others = (topic) => [...hub.sockets].filter((s) => s !== me && s.topics.has(topic));
    const all = (topic) => [...hub.sockets].filter((s) => s.topics.has(topic));
    const state = (topic) => { const st = {}; for (const [k, v] of hub.presence) if (v.topic === topic) st[v.key] = { metas: [v.meta] }; return st; };
    const leave = (topic) => {
      const mine = [...hub.presence].filter(([, v]) => v.sock === me && v.topic === topic);
      for (const [k, v] of mine) { hub.presence.delete(k); for (const s of all(topic)) if (s !== me) s.ws.send(JSON.stringify([s.topics.get(topic), null, topic, 'presence_diff', { joins: {}, leaves: { [v.key]: { metas: [v.meta] } } }])); }
    };
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        const m = readPush(raw);
        if (!m || hub.drop) return;
        hub.messages.push({ from: me.id, event: m.event, payload: m.payload });
        const out = others(m.topic);
        const go = () => { for (const s of out) { try { s.ws.send(JSON.stringify([null, null, m.topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload }])); } catch { /* closed */ } } };
        if (hub.hold) hub.queue.push(go); else go();
        return;
      }
      let msg; try { msg = JSON.parse(raw); } catch { return; }
      const [joinRef, ref, topic, event, payload] = msg;
      if (topic === 'phoenix' && event === 'heartbeat') { send([null, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]); return; }
      if (event === 'phx_join') {
        if (hub.off) { send([joinRef, ref, topic, 'phx_reply', { status: 'error', response: { reason: 'Unauthorized' } }]); return; }
        me.topics.set(topic, joinRef);
        send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]);
        send([joinRef, null, topic, 'presence_state', state(topic)]);
        return;
      }
      if (event === 'phx_leave') { leave(topic); me.topics.delete(topic); send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]); return; }
      if (event === 'presence') {
        send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]);
        const key = payload?.payload?.key ?? `s${me.id}`;
        if (payload?.event === 'track') {
          const meta = { ...payload.payload, phx_ref: `r${Date.now()}${Math.random()}` };
          const k = `${topic}|${key}`;
          const was = hub.presence.get(k);
          hub.presence.set(k, { topic, key, meta, sock: me });
          for (const s of all(topic)) s.ws.send(JSON.stringify([s.topics.get(topic), null, topic, 'presence_diff', { joins: { [key]: { metas: [meta] } }, leaves: was ? { [key]: { metas: [was.meta] } } : {} }]));
        } else if (payload?.event === 'untrack') leave(topic);
        return;
      }
      if (event === 'broadcast') {
        // (a JSON broadcast, older clients)
        send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]);
        if (hub.drop) return;
        hub.messages.push({ from: me.id, event: payload?.event, payload: payload?.payload });
        const out = others(topic);
        const go = () => { for (const s of out) { try { s.ws.send(JSON.stringify([null, null, topic, 'broadcast', payload])); } catch { /* closed */ } } };
        if (hub.hold) hub.queue.push(go); else go();
        return;
      }
      // access_token and the rest: fine
      if (ref) send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]);
    });
    ws.onClose(() => { for (const t of [...me.topics.keys()]) leave(t); hub.sockets.delete(me); });
  });
}
