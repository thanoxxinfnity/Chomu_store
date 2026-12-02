// Login-free review relay. Secrets (Worker env): GH_TOKEN. Vars: OWNER, REPO.
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST,OPTIONS" };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "content-type": "application/json" } });
export default { async fetch(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return j({ error: "POST only" }, 405);
  const b = await req.json().catch(() => ({})), slug = String(b.slug || "").replace(/[^a-z0-9-]/g, "").slice(0, 60);
  const stars = Math.min(5, Math.max(1, parseInt(b.rating) || 0)), name = String(b.name || "Anon").replace(/[\r\n|]/g, " ").slice(0, 24);
  const text = String(b.text || "").trim().slice(0, 800);
  if (!slug || !stars || text.length < 2) return j({ error: "bad input" }, 400);
  const api = (p, o = {}) => fetch(`https://api.github.com/repos/${env.OWNER}/${env.REPO}${p}`, { ...o, headers: { Authorization: `Bearer ${env.GH_TOKEN}`, "User-Agent": "chomu-relay", "content-type": "application/json" } });
  const title = `REVIEWS:${slug}`, list = await (await api("/issues?state=open&per_page=100")).json();
  let issue = list.find(i => i.title === title);
  if (!issue) issue = await (await api("/issues", { method: "POST", body: JSON.stringify({ title, body: "Reviews for " + slug }) })).json();
  const r = await api(`/issues/${issue.number}/comments`, { method: "POST", body: JSON.stringify({ body: `[REVIEW] ${"★".repeat(stars)}${"☆".repeat(5 - stars)} | ${stars} | ${name}\n${text.replace(/\[DEV_REPLY\]/gi, "")}` }) });
  return j({ ok: r.ok }, r.ok ? 200 : 502);
} };
