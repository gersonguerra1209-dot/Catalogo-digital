// Vitrine: cliente toca em "Pagar agora". Cria o pedido e o pagamento na conta Mercado Pago DA LOJA.
const { json, base, db, tokenDaLoja } = require("./_mploja");
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { erro: "Use POST" });
  if (!process.env.SUPABASE_SERVICE_KEY) return json(503, { erro: "Pagamento indisponível agora" });
  try {
    const { perfume, zap } = JSON.parse(event.body || "{}");
    if (!/^[0-9a-f-]{36}$/i.test(String(perfume))) return json(400, { erro: "Perfume inválido" });
    const pr = await db(`perfumes?id=eq.${perfume}&select=id,nome,preco,esgotado,loja_id,foto_url`);
    const p = (pr.data || [])[0]; if (!p || p.esgotado) return json(400, { erro: "Esse perfume não está disponível" });
    const lr = await db(`lojas?id=eq.${p.loja_id}&select=id,nome,slug,ativo_ate,mp_pago_on`);
    const L = (lr.data || [])[0];
    if (!L || !L.mp_pago_on || new Date(L.ativo_ate + "T23:59:59") < new Date()) return json(400, { erro: "Essa loja não recebe pagamento online" });
    const token = await tokenDaLoja(L.id); if (!token) return json(400, { erro: "Essa loja não recebe pagamento online" });
    // registra o pedido (mesmo código PD-0000 do WhatsApp)
    const rc = await db("rpc/registrar_pedido", { method: "POST", body: JSON.stringify({ p_perfume: p.id, p_zap: zap || null }) });
    const codigo = rc.data; if (!codigo) return json(400, { erro: "Não consegui registrar o pedido" });
    const pd = await db(`pedidos?loja_id=eq.${L.id}&codigo=eq.${encodeURIComponent(codigo)}&select=id&order=criado_em.desc&limit=1`);
    const pedido = (pd.data || [])[0]; if (!pedido) return json(500, { erro: "Pedido não encontrado" });
    const B = base(event), volta = (r) => `${B}/${L.slug}?pago=${r}&ped=${encodeURIComponent(codigo)}`;
    const mp = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: p.id, title: `${p.nome} — ${L.nome}`, quantity: 1, unit_price: Number(p.preco), currency_id: "BRL", picture_url: p.foto_url || undefined }],
        external_reference: pedido.id,
        notification_url: `${B}/.netlify/functions/mp-loja-webhook?l=${L.id}`,
        back_urls: { success: volta("ok"), pending: volta("pendente"), failure: volta("falhou") },
        auto_return: "approved",
        statement_descriptor: L.nome.slice(0, 22)
      })
    });
    const d = await mp.json();
    if (!mp.ok || !d.init_point) return json(502, { erro: "O Mercado Pago não abriu agora. Tente pelo WhatsApp." });
    return json(200, { link: d.init_point, codigo });
  } catch (e) { return json(500, { erro: "Erro ao abrir o pagamento" }); }
};
