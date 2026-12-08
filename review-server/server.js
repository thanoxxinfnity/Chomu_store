// CHoMU review server. Zero dependencies (Node 18+). Run: node server.js
// Env: PORT (default 3000), DATA_DIR (default ./data), ADMIN_KEY (needed for dev replies / delete), ORIGIN (default *)
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000, DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ADMIN = process.env.ADMIN_KEY || "", ORIGIN = process.env.ORIGIN || "*";
fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, "reviews.json");
let db = { next: 1, reviews: [] };
try { db = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) {}
let saving = false, dirty = false;
function save() { dirty = true; if (saving) return; saving = true;
  const go = () => { dirty = false; fs.writeFile(FILE + ".tmp", JSON.stringify(db), err => { if (!err) fs.renameSync(FILE + ".tmp", FILE); saving = false; if (dirty) { saving = true; go(); } }); };
  go(); }
const hits = new Map();
const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "content-type,x-admin-key", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let d = ""; req.on("data", c => { d += c; if (d.length > 20000) req.destroy(); }); req.on("end", () => { try { r(JSON.parse(d || "{}")); } catch (e) { r({}); } }); });
const clean = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const slugOf = s => String(s || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
const pub = r => ({ id: r.id, n: r.n, name: r.name, text: r.text, at: r.at, rep: r.rep || [] });
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), p = u.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (p === "/" || p === "/health") return send(res, 200, { ok: true, reviews: db.reviews.length });
  if (req.method === "GET" && p === "/summary") {
    const o = {}; for (const r of db.reviews) { const s = o[r.slug] || (o[r.slug] = { sum: 0, n: 0 }); s.sum += r.n; s.n++; }
    for (const k in o) o[k] = { avg: o[k].sum / o[k].n, n: o[k].n };
    return send(res, 200, o);
  }
  let m = /^\/reviews\/([a-z0-9-]+)$/.exec(p);
  if (req.method === "GET" && m) return send(res, 200, db.reviews.filter(r => r.slug === m[1]).map(pub).reverse());
  if (req.method === "POST" && p === "/review") {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim(), now = Date.now();
    const rec = (hits.get(ip) || []).filter(t => now - t < 60000);
    if (rec.length >= 5) return send(res, 429, { error: "slow down" });
    rec.push(now); hits.set(ip, rec);
    const b = await body(req);
    if (b.website) return send(res, 200, { ok: true });
    const slug = slugOf(b.slug), n = Math.min(5, Math.max(0, parseInt(b.rating) || 0));
    if (!slug || !n) return send(res, 400, { error: "bad input" });
    db.reviews.push({ id: db.next++, slug, n, name: clean(b.name, 40).replace(/[\r\n]/g, " ") || "Anon", text: clean(b.text, 800), at: new Date().toISOString(), rep: [] });
    save(); return send(res, 200, { ok: true });
  }
  // dev actions (need ADMIN_KEY)
  if ((p === "/reply" || p.startsWith("/review/")) && (!ADMIN || req.headers["x-admin-key"] !== ADMIN)) return send(res, 401, { error: "unauthorized" });
  if (req.method === "POST" && p === "/reply") {
    const b = await body(req), r = db.reviews.find(x => x.id === +b.id);
    if (!r) return send(res, 404, { error: "no such review" });
    r.rep = r.rep || []; r.rep.push({ text: clean(b.text, 800), at: new Date().toISOString() }); save(); return send(res, 200, { ok: true });
  }
  m = /^\/review\/(\d+)$/.exec(p);
  if (req.method === "DELETE" && m) { db.reviews = db.reviews.filter(x => x.id !== +m[1]); save(); return send(res, 200, { ok: true }); }
  send(res, 404, { error: "not found" });
}).listen(PORT, () => console.log("review server on " + PORT));
