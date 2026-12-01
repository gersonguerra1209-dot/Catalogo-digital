// Ferramentas do Mercado Pago DA LOJA (dinheiro cai na conta da dona, não na do GD)
const crypto = require("crypto");
const SUPA = "https://sbcotxamjsojtqbfkyhm.supabase.co";
const ANON = "sb_publishable_aGDtHnBTeGn_bscaJzxSug_TtGYoZpl";
const CLIENT_ID = () => process.env.MP_CLIENT_ID || "4334126376768005";
const chave = (k) => (String(k).startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` });
const json = (code, obj) => ({ statusCode: code, headers: { "content-type": "application/json" }, body: JSON.stringify(obj) });
const base = (event) => `https://${event.headers["x-forwarded-host"] || event.headers.host}`;
const redirectUri = (event) => `${base(event)}/.netlify/functions/mp-oauth`;

async function db(path, opts = {}) {
  const SERV = process.env.SUPABASE_SERVICE_KEY;
  const r = await fetch(`${SUPA}/rest/v1/${path}`, { ...opts, headers: { ...chave(SERV), "Content-Type": "application/json", Prefer: "return=representation", ...(opts.headers || {}) } });
  const t = await r.text(); return { ok: r.ok, status: r.status, data: t ? JSON.parse(t) : null };
}
// quem está logada no painel → a loja dela
async function lojaDoUsuario(event) {
  const token = String(event.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const u = await fetch(`${SUPA}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!u.ok) return null;
  const user = await u.json();
  const r = await db(`lojas?owner_id=eq.${user.id}&select=id,nome,slug`);
  return (r.data || [])[0] || null;
}
// token da loja, renovando sozinho quando estiver perto de vencer
async function tokenDaLoja(lojaId) {
  const r = await db(`loja_mp?loja_id=eq.${lojaId}&select=*`);
  const c = (r.data || [])[0]; if (!c) return null;
  if (new Date(c.expira_em) - Date.now() > 3 * 864e5) return c.access_token;
  const t = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID(), client_secret: process.env.MP_CLIENT_SECRET, grant_type: "refresh_token", refresh_token: c.refresh_token })
  });
  const d = await t.json();
  if (!t.ok || !d.access_token) return c.access_token; // tenta com o antigo mesmo
  await db(`loja_mp?loja_id=eq.${lojaId}`, { method: "PATCH", body: JSON.stringify({ access_token: d.access_token, refresh_token: d.refresh_token || c.refresh_token, expira_em: new Date(Date.now() + (d.expires_in || 15552000) * 1000).toISOString() }) });
  return d.access_token;
}
const aleatorio = (n = 48) => crypto.randomBytes(n).toString("base64url");
const desafio = (v) => crypto.createHash("sha256").update(v).digest("base64url");
module.exports = { SUPA, CLIENT_ID, json, base, redirectUri, db, lojaDoUsuario, tokenDaLoja, aleatorio, desafio };
