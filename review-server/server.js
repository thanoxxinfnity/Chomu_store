// CHoMU review server. Zero dependencies (Node 18+). Run: node server.js
// Env: PORT (default 3000), DATA_DIR (default ./data), ADMIN_KEY (needed for dev replies / delete), ORIGIN (default *)
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000, DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ADMIN = process.env.ADMIN_KEY || "", ORIGIN = process.env.ORIGIN || "*";
fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, "reviews.json");
// ---- storage: SQLite (node:sqlite, built in, no sign-in, no limit in practice) with JSON fallback ----
let S;
try {
  const { DatabaseSync } = require("node:sqlite");
  const q = new DatabaseSync(path.join(DIR, "reviews.db"));
  q.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT, n INTEGER, name TEXT, text TEXT, at TEXT); CREATE INDEX IF NOT EXISTS ix_slug ON reviews(slug); CREATE TABLE IF NOT EXISTS replies(rid INTEGER, text TEXT, at TEXT); CREATE INDEX IF NOT EXISTS ix_rid ON replies(rid);");
  try { // one-time import of the old JSON file
    const old = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (!q.prepare("SELECT COUNT(*) c FROM reviews").get().c) for (const r of old.reviews) {
      q.prepare("INSERT INTO reviews(id,slug,n,name,text,at) VALUES(?,?,?,?,?,?)").run(r.id, r.slug, r.n, r.name, r.text, r.at);
      for (const p of r.rep || []) q.prepare("INSERT INTO replies VALUES(?,?,?)").run(r.id, p.text, p.at);
    }
  } catch (e) {}
  S = {
    kind: "sqlite",
    count: () => q.prepare("SELECT COUNT(*) c FROM reviews").get().c,
    summary: () => { const o = {}; for (const r of q.prepare("SELECT slug, AVG(n) avg, COUNT(*) n FROM reviews GROUP BY slug").all()) o[r.slug] = { avg: r.avg, n: r.n }; return o; },
    list: slug => q.prepare("SELECT id,n,name,text,at FROM reviews WHERE slug=? ORDER BY id DESC LIMIT 500").all(slug).map(r => ({ ...r, rep: q.prepare("SELECT text,at FROM replies WHERE rid=? ORDER BY rowid").all(r.id) })),
    all: () => q.prepare("SELECT id,slug,n,name,text,at FROM reviews ORDER BY id DESC LIMIT 1000").all().map(r => ({ ...r, rep: q.prepare("SELECT text,at FROM replies WHERE rid=? ORDER BY rowid").all(r.id) })),
    add: r => { q.prepare("INSERT INTO reviews(slug,n,name,text,at) VALUES(?,?,?,?,?)").run(r.slug, r.n, r.name, r.text, r.at); },
    reply: (id, text) => { if (!q.prepare("SELECT 1 x FROM reviews WHERE id=?").get(id)) return false; q.prepare("INSERT INTO replies VALUES(?,?,?)").run(id, text, new Date().toISOString()); return true; },
    del: id => { q.prepare("DELETE FROM reviews WHERE id=?").run(id); q.prepare("DELETE FROM replies WHERE rid=?").run(id); }
  };
} catch (e) {
  let db = { next: 1, reviews: [] };
  try { db = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e2) {}
  let saving = false, dirty = false;
  const save = () => { dirty = true; if (saving) return; saving = true;
    const go = () => { dirty = false; fs.writeFile(FILE + ".tmp", JSON.stringify(db), err => { if (!err) fs.renameSync(FILE + ".tmp", FILE); saving = false; if (dirty) { saving = true; go(); } }); }; go(); };
  S = {
    kind: "json",
    count: () => db.reviews.length,
    summary: () => { const o = {}; for (const r of db.reviews) { const s = o[r.slug] || (o[r.slug] = { sum: 0, n: 0 }); s.sum += r.n; s.n++; } for (const k in o) o[k] = { avg: o[k].sum / o[k].n, n: o[k].n }; return o; },
    list: slug => db.reviews.filter(r => r.slug === slug).map(r => ({ id: r.id, n: r.n, name: r.name, text: r.text, at: r.at, rep: r.rep || [] })).reverse(),
    all: () => db.reviews.slice(-1000).reverse().map(r => ({ id: r.id, slug: r.slug, n: r.n, name: r.name, text: r.text, at: r.at, rep: r.rep || [] })),
    add: r => { db.reviews.push({ id: db.next++, ...r, rep: [] }); save(); },
    reply: (id, text) => { const r = db.reviews.find(x => x.id === id); if (!r) return false; (r.rep = r.rep || []).push({ text, at: new Date().toISOString() }); save(); return true; },
    del: id => { db.reviews = db.reviews.filter(x => x.id !== id); save(); }
  };
}
const hits = new Map();
const send = (res, code, obj) => { const h = { "content-type": "application/json", "cache-control": "no-store" };
  if (ORIGIN !== "none") Object.assign(h, { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "content-type,x-admin-key", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" }); // ORIGIN=none when the host already adds CORS headers
  res.writeHead(code, h); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let d = ""; req.on("data", c => { d += c; if (d.length > 20000) req.destroy(); }); req.on("end", () => { try { r(JSON.parse(d || "{}")); } catch (e) { r({}); } }); });
const clean = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const slugOf = s => String(s || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), p = u.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (p === "/" || p === "/health") return send(res, 200, { ok: true, reviews: S.count(), storage: S.kind });
  if (req.method === "GET" && p === "/summary") {
    return send(res, 200, S.summary());
  }
  let m = /^\/reviews\/([a-z0-9-]+)$/.exec(p);
  if (req.method === "GET" && m) return send(res, 200, S.list(m[1]));
  if (req.method === "POST" && p === "/review") {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim(), now = Date.now();
    const rec = (hits.get(ip) || []).filter(t => now - t < 60000);
    if (rec.length >= 5) return send(res, 429, { error: "slow down" });
    rec.push(now); hits.set(ip, rec);
    const b = await body(req);
    if (b.website) return send(res, 200, { ok: true });
    const slug = slugOf(b.slug), n = Math.min(5, Math.max(0, parseInt(b.rating) || 0));
    if (!slug || !n) return send(res, 400, { error: "bad input" });
    S.add({ slug, n, name: clean(b.name, 40).replace(/[\r\n]/g, " ") || "Anon", text: clean(b.text, 800), at: new Date().toISOString() });
    return send(res, 200, { ok: true });
  }
  // dev actions (need ADMIN_KEY)
  if ((p === "/reply" || p === "/all" || p.startsWith("/review/")) && (!ADMIN || req.headers["x-admin-key"] !== ADMIN)) return send(res, 401, { error: "unauthorized" });
  if (req.method === "GET" && p === "/all") return send(res, 200, S.all());
  if (req.method === "POST" && p === "/reply") {
    const b = await body(req);
    if (!S.reply(+b.id, clean(b.text, 800))) return send(res, 404, { error: "no such review" });
    return send(res, 200, { ok: true });
  }
  m = /^\/review\/(\d+)$/.exec(p);
  if (req.method === "DELETE" && m) { S.del(+m[1]); return send(res, 200, { ok: true }); }
  send(res, 404, { error: "not found" });
}).listen(PORT, () => console.log("review server on " + PORT));
