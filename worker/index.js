// เซิร์ฟเวอร์ซิงก์: เก็บข้อมูลที่ล็อกมาแล้วจากเครื่อง อ่านเนื้อหาไม่ได้
// GET /sync/<ห้อง>  PUT /sync/<ห้อง> (ต้องบอก x-rev ที่เห็นล่าสุด)  DELETE /sync/<ห้อง>
import { DurableObject } from 'cloudflare:workers';

const MAX_BYTES = 1_500_000; // แถวใน SQLite ใหญ่สุด 2 MB
const MAX_ROOMS = 3; // แอปใช้คนเดียว จำกัดไว้กันคนอื่นมาฝากข้อมูล
const reply = (status, body = null, h = {}) =>
  new Response(body, { status, headers: { 'x-sync': '1', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export class Vault extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, auth TEXT NOT NULL, rev INTEGER NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL)');
  }
  // ทำงานทีละคำขอ จึงไม่มีสองเครื่องเขียนทับกันพร้อมกัน
  run(method, id, auth, rev, data) {
    const row = this.sql.exec('SELECT auth, rev, data FROM rooms WHERE id = ?', id).toArray()[0];
    if (row && row.auth !== auth) return { status: 403 };
    if (method === 'GET') return row ? { status: 200, rev: row.rev, data: row.data } : { status: 404 };
    if (method === 'DELETE') { this.sql.exec('DELETE FROM rooms WHERE id = ?', id); return { status: 204 }; }
    if (!row) {
      if (rev !== 0) return { status: 404 };
      if (this.sql.exec('SELECT COUNT(*) AS n FROM rooms').one().n >= MAX_ROOMS) return { status: 507 };
      this.sql.exec('INSERT INTO rooms VALUES (?, ?, 1, ?, ?)', id, auth, data, Date.now());
      return { status: 200, rev: 1 };
    }
    if (rev !== row.rev) return { status: 409, rev: row.rev };
    this.sql.exec('UPDATE rooms SET rev = ?, data = ?, at = ? WHERE id = ?', rev + 1, data, Date.now(), id);
    return { status: 200, rev: rev + 1 };
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/sync/')) return env.ASSETS.fetch(req);
    const id = url.pathname.slice(6), key = req.headers.get('authorization') || '', method = req.method;
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return reply(403);
    if (!/^[0-9a-f]{32}$/.test(id) || !/^Bearer [0-9a-f]{64}$/.test(key)) return reply(400);
    if (!['GET', 'PUT', 'DELETE'].includes(method)) return reply(405);
    let data = null, rev = 0;
    if (method === 'PUT') {
      rev = Number(req.headers.get('x-rev'));
      if (!Number.isSafeInteger(rev) || rev < 0) return reply(400);
      if (Number(req.headers.get('content-length')) > MAX_BYTES) return reply(413);
      data = await req.arrayBuffer();
      if (!data.byteLength || data.byteLength > MAX_BYTES) return reply(413);
    }
    const auth = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))); // เก็บแค่ลายนิ้วมือของกุญแจ
    const r = await env.VAULT.get(env.VAULT.idFromName('main')).run(method, id, auth, rev, data);
    return reply(r.status, r.data ?? null, { ...(r.rev ? { 'x-rev': String(r.rev) } : {}), ...(r.data ? { 'content-type': 'application/octet-stream' } : {}) });
  }
};
