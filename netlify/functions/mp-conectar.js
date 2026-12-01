// Painel: "Conectar meu Mercado Pago" (devolve o link de autorização) e "Desconectar".
const { CLIENT_ID, json, redirectUri, db, lojaDoUsuario, aleatorio, desafio } = require("./_mploja");
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { erro: "Use POST" });
  if (!process.env.SUPABASE_SERVICE_KEY || !process.env.MP_CLIENT_SECRET) return json(503, { erro: "Pagamento online ainda não liberado. Fale com o GD." });
  const loja = await lojaDoUsuario(event);
  if (!loja) return json(401, { erro: "Entre no painel de novo" });
  const { acao } = JSON.parse(event.body || "{}");
  if (acao === "desconectar") {
    await db(`loja_mp?loja_id=eq.${loja.id}`, { method: "DELETE" });
    await db(`lojas?id=eq.${loja.id}`, { method: "PATCH", body: JSON.stringify({ mp_pago_on: false }) });
    return json(200, { ok: true });
  }
  const state = aleatorio(24), verifier = aleatorio(48);
  await db(`mp_oauth?criado_em=lt.${new Date(Date.now() - 864e5).toISOString()}`, { method: "DELETE" }); // limpa pedidos velhos
  const ins = await db("mp_oauth", { method: "POST", body: JSON.stringify({ state, loja_id: loja.id, verifier }) });
  if (!ins.ok) return json(500, { erro: "Não consegui iniciar a conexão" });
  const q = new URLSearchParams({ client_id: CLIENT_ID(), response_type: "code", platform_id: "mp", state, redirect_uri: redirectUri(event), code_challenge: desafio(verifier), code_challenge_method: "S256" });
  return json(200, { link: `https://auth.mercadopago.com.br/authorization?${q}` });
};
