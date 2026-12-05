// POST /api/review  { slug, rating(1-5), name?, text? }
// Needs the env var GH_TOKEN (fine-grained token, Issues: read & write, only on this repo). Never sent to the browser.
const OWNER = "thanoxxinfnity", REPO = "Chomu_store";
const hits = new Map();
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const T = process.env.GH_TOKEN;
  if (!T) return res.status(503).json({ error: "not configured" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0] || "x", now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 5) return res.status(429).json({ error: "slow down" });
  recent.push(now); hits.set(ip, recent);
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  if (b.website) return res.status(200).json({ ok: true }); // honeypot
  const slug = String(b.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
  const stars = Math.min(5, Math.max(0, parseInt(b.rating) || 0));
  const name = String(b.name || "Anon").replace(/[\r\n|]/g, " ").trim().slice(0, 40) || "Anon";
  const text = String(b.text || "").replace(/\[DEV_REPLY\]|\[REVIEW\]/gi, "").trim().slice(0, 800);
  if (!slug || !stars) return res.status(400).json({ error: "bad input" });
  const gh = (p, o = {}) => fetch(`https://api.github.com/repos/${OWNER}/${REPO}${p}`, {
    ...o, headers: { Authorization: `Bearer ${T}`, "User-Agent": "chomu-store", "Content-Type": "application/json", Accept: "application/vnd.github+json" } });
  try {
    const title = `REVIEWS:${slug}`;
    const list = await (await gh("/issues?state=open&per_page=100")).json();
    let issue = Array.isArray(list) ? list.find(i => i.title === title) : null;
    if (!issue) {
      const c = await gh("/issues", { method: "POST", body: JSON.stringify({ title, body: "Ratings and reviews for " + slug }) });
      if (!c.ok) return res.status(502).json({ error: "github" });
      issue = await c.json();
    }
    const r = await gh(`/issues/${issue.number}/comments`, { method: "POST",
      body: JSON.stringify({ body: `[REVIEW] ${"★".repeat(stars)}${"☆".repeat(5 - stars)} | ${stars} | ${name}\n${text}` }) });
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok });
  } catch (e) { return res.status(502).json({ error: "network" }); }
};
