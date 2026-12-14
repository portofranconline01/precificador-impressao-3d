// Cria o pagamento no Mercado Pago (Checkout Pro) a partir das peças escolhidas.
// O preço vem sempre do catálogo guardado no servidor, nunca do navegador.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SITE_URL = Deno.env.get("SITE_URL") ?? "https://portofranconline01.github.io/precificador-impressao-3d/";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  let body: { ids?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64)
    : [];
  if (ids.length === 0 || ids.length > 20) return json({ error: "Escolha de 1 a 20 peças." }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: row, error } = await supabase.from("precificador3d_content").select("data").eq("id", "catalogo").single();
  if (error || !row) return json({ error: "Vitrine indisponível no momento." }, 503);
  const catalog: Array<Record<string, unknown>> = Array.isArray((row.data as any)?.items) ? (row.data as any).items : [];

  const chosen: Array<{ id: string; title: string; unit_price: number }> = [];
  for (const id of ids) {
    const p = catalog.find((x) => x && x.id === id);
    const price = Number(p?.price);
    // O catálogo guarda o preço só das peças com valor público (ver publicItem no app.js).
    if (!p || !Number.isFinite(price) || price <= 0) {
      return json({ error: `"${String(p?.name ?? "Uma peça")}" não tem valor público para compra online. Envie pelo WhatsApp.` }, 400);
    }
    chosen.push({ id, title: String(p.name).slice(0, 120), unit_price: Math.round(price * 100) / 100 });
  }

  const orderId = crypto.randomUUID();
  const total = Math.round(chosen.reduce((s, i) => s + i.unit_price, 0) * 100) / 100;
  const { error: insertError } = await supabase.from("pedidos").insert({ id: orderId, status: "pendente", total, items: chosen });
  if (insertError) return json({ error: "Não foi possível registrar o pedido." }, 500);

  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": orderId,
    },
    body: JSON.stringify({
      items: chosen.map((i) => ({ id: i.id, title: i.title, quantity: 1, unit_price: i.unit_price, currency_id: "BRL" })),
      external_reference: orderId,
      notification_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/mp-webhook`,
      back_urls: { success: `${SITE_URL}?pedido=ok`, pending: `${SITE_URL}?pedido=pendente`, failure: `${SITE_URL}?pedido=erro` },
      auto_return: "approved",
    }),
  });
  if (!res.ok) {
    await supabase.from("pedidos").update({ status: "erro" }).eq("id", orderId);
    return json({ error: "Não foi possível iniciar o pagamento. Tente de novo ou envie pelo WhatsApp." }, 502);
  }
  const pref = await res.json();
  await supabase.from("pedidos").update({ mp_preference_id: String(pref.id) }).eq("id", orderId);
  return json({ init_point: pref.init_point, order: orderId });
});
