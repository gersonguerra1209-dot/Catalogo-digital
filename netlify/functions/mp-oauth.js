// O Mercado Pago volta para cá depois que a dona autoriza. Guardamos o token da conta dela.
const { CLIENT_ID, redirectUri, db } = require("./_mploja");
const volta = (event, r) => ({ statusCode: 302, headers: { Location: `/painel.html?mp=${r}#loj` }, body: "" });
exports.handler = async (event) => {
  const { code, state, error } = event.queryStringParameters || {};
  if (error || !code || !state) return volta(event, "cancelado");
  const s = await db(`mp_oauth?state=eq.${encodeURIComponent(state)}&select=*`);
  const p = (s.data || [])[0];
  if (!p || Date.now() - new Date(p.criado_em) > 30 * 60e3) return volta(event, "expirado");
  await db(`mp_oauth?state=eq.${encodeURIComponent(state)}`, { method: "DELETE" }); // só vale uma vez
  const t = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID(), client_secret: process.env.MP_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: redirectUri(event), code_verifier: p.verifier })
  });
  const d = await t.json();
  if (!t.ok || !d.access_token) return volta(event, "erro");
  await db("loja_mp", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({
    loja_id: p.loja_id, mp_user_id: String(d.user_id || ""), access_token: d.access_token, refresh_token: d.refresh_token || "",
    expira_em: new Date(Date.now() + (d.expires_in || 15552000) * 1000).toISOString(), conectado_em: new Date().toISOString()
  }) });
  await db(`lojas?id=eq.${p.loja_id}`, { method: "PATCH", body: JSON.stringify({ mp_pago_on: true }) });
  return volta(event, "ok");
};
