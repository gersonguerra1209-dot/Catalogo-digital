// O Mercado Pago da LOJA avisa aqui quando o cliente paga. O pedido vira "Pago ✅" e "Vendido" sozinho.
const { db, tokenDaLoja } = require("./_mploja");
const ok = { statusCode: 200, body: "ok" };
exports.handler = async (event) => {
  try {
    const q = event.queryStringParameters || {};
    let corpo = {}; try { corpo = JSON.parse(event.body || "{}"); } catch (e) {}
    const tipo = corpo.type || corpo.topic || q.type || q.topic;
    const id = (corpo.data && corpo.data.id) || q["data.id"] || q.id;
    const lojaId = q.l;
    if (tipo !== "payment" || !id || !/^[0-9a-f-]{36}$/i.test(String(lojaId))) return ok;
    const token = await tokenDaLoja(lojaId); if (!token) return ok;
    // nunca confia no aviso: confere o pagamento direto no Mercado Pago
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return ok;
    const pg = await r.json();
    if (pg.status !== "approved" || !/^[0-9a-f-]{36}$/i.test(String(pg.external_reference))) return ok;
    const pd = await db(`pedidos?id=eq.${pg.external_reference}&loja_id=eq.${lojaId}&select=id,preco,pago,status`);
    const pedido = (pd.data || [])[0]; if (!pedido || pedido.pago) return ok;
    if (Number(pg.transaction_amount) + 0.01 < Number(pedido.preco)) return ok; // valor menor que o do pedido: não marca
    await db(`pedidos?id=eq.${pedido.id}&pago=eq.false`, { method: "PATCH", body: JSON.stringify({ pago: true, pago_em: new Date().toISOString(), mp_pagamento: String(pg.id), status: "vendido" }) });
    return ok;
  } catch (e) { return ok; }
};
