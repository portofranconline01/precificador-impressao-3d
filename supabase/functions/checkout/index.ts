// Cria o pagamento no Mercado Pago (Checkout Pro) a partir das peças escolhidas.
// Preço e estoque vêm sempre do catálogo guardado no servidor, nunca do navegador.
// Quantidade acima do estoque vira encomenda: o pagamento cobre tudo e o pedido guarda a divisão.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SITE_URL = Deno.env.get("SITE_URL") ?? "https://portofranconline01.github.io/precificador-impressao-3d/";
const MAX_UNITS = 20;

type Line = { id: string; qty: number };
type Cliente = { nome: string; cpf: string; email: string; tel: string; cep: string; rua: string; numero: string; compl: string; bairro: string; cidade: string; uf: string };

// Valida os dados do cliente no servidor (o navegador também valida).
function readCliente(raw: unknown): Cliente | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const s = (k: string, max: number) => (typeof c[k] === "string" ? (c[k] as string).trim().slice(0, max) : "");
  const digits = (v: string) => v.replace(/\D/g, "");
  const cliente: Cliente = {
    nome: s("nome", 120), cpf: digits(s("cpf", 14)), email: s("email", 120), tel: digits(s("tel", 20)),
    cep: digits(s("cep", 9)), rua: s("rua", 120), numero: s("numero", 10), compl: s("compl", 60),
    bairro: s("bairro", 80), cidade: s("cidade", 80), uf: s("uf", 2).toUpperCase(),
  };
  const ok = cliente.nome.split(/\s+/).filter(Boolean).length >= 2 && cliente.cpf.length === 11
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email) && cliente.tel.length >= 10 && cliente.tel.length <= 11
    && cliente.cep.length === 8 && !!cliente.rua && !!cliente.numero && !!cliente.bairro && !!cliente.cidade
    && /^[A-Z]{2}$/.test(cliente.uf);
  return ok ? cliente : null;
}
type Chosen = { id: string; title: string; unit_price: number; quantity: number; ready: number; order: number };

// Aceita o formato novo ({ items: [{ id, qty }] }) e o antigo ({ ids: [id, ...] }, uma unidade por id).
function readLines(body: Record<string, unknown>): Line[] | null {
  const raw: Array<{ id: unknown; qty: unknown }> = Array.isArray(body.items)
    ? body.items.map((x: any) => ({ id: x?.id, qty: x?.qty ?? 1 }))
    : Array.isArray(body.ids)
    ? body.ids.map((id: unknown) => ({ id, qty: 1 }))
    : [];
  const byId = new Map<string, number>();
  for (const r of raw) {
    if (typeof r.id !== "string" || r.id.length === 0 || r.id.length > 64) return null;
    const qty = Number(r.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_UNITS) return null;
    byId.set(r.id, (byId.get(r.id) ?? 0) + qty);
  }
  const lines = [...byId].map(([id, qty]) => ({ id, qty }));
  const units = lines.reduce((s, l) => s + l.qty, 0);
  if (lines.length === 0 || units > MAX_UNITS) return null;
  return lines;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const lines = readLines(body);
  if (!lines) return json({ error: `Escolha de 1 a ${MAX_UNITS} peças no total, com quantidades válidas.` }, 400);
  const cliente = readCliente(body.cliente);
  if (!cliente) return json({ error: "Confira seus dados para o pedido (nome completo, CPF, e-mail, WhatsApp e endereço)." }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: row, error } = await supabase.from("precificador3d_content").select("data").eq("id", "catalogo").single();
  if (error || !row) return json({ error: "Vitrine indisponível no momento." }, 503);
  const catalog: Array<Record<string, unknown>> = Array.isArray((row.data as any)?.items) ? (row.data as any).items : [];

  const chosen: Chosen[] = [];
  for (const line of lines) {
    const p = catalog.find((x) => x && x.id === line.id);
    const price = Number(p?.price);
    // O catálogo guarda o preço só das peças com valor público (ver publicItem no app.js).
    if (!p || !Number.isFinite(price) || price <= 0) {
      return json({ error: `"${String(p?.name ?? "Uma peça")}" não tem valor público para compra online. Envie pelo WhatsApp.` }, 400);
    }
    const stockRaw = p.stock;
    const stock = typeof stockRaw === "number" && Number.isInteger(stockRaw) && stockRaw > 0 ? stockRaw : 0;
    const ready = Math.min(line.qty, stock);
    chosen.push({
      id: line.id,
      title: String(p.name).slice(0, 120),
      unit_price: Math.round(price * 100) / 100,
      quantity: line.qty,
      ready,
      order: line.qty - ready,
    });
  }

  const orderId = crypto.randomUUID();
  const pixOnly = body.metodo === "pix";
  const mpPix = body.metodo === "mp_pix";
  const total = Math.round(chosen.reduce((s, i) => s + i.unit_price * i.quantity, 0) * 100) / 100;
  const { error: insertError } = await supabase.from("pedidos").insert({ id: orderId, status: pixOnly ? "aguardando_pix" : "pendente", total, items: chosen, cliente });
  if (insertError) return json({ error: "Não foi possível registrar o pedido." }, 500);
  // Pix próprio: o pagamento é conferido no banco e o pedido é marcado como pago à mão.
  if (pixOnly) return json({ order: orderId, total, pix: true });

  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": orderId,
    },
    body: JSON.stringify({
      items: chosen.map((i) => ({
        id: i.id,
        title: (i.order > 0 ? `${i.title} (${i.ready} pronta entrega + ${i.order} sob encomenda)` : i.title).slice(0, 250),
        quantity: i.quantity,
        unit_price: i.unit_price,
        currency_id: "BRL",
      })),
      external_reference: orderId,
      payer: {
        name: cliente.nome.split(" ")[0],
        surname: cliente.nome.split(" ").slice(1).join(" "),
        email: cliente.email,
        identification: { type: "CPF", number: cliente.cpf },
        phone: { area_code: cliente.tel.slice(0, 2), number: cliente.tel.slice(2) },
        address: { zip_code: cliente.cep, street_name: cliente.rua, street_number: cliente.numero },
      },
      notification_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/mp-webhook`,
      back_urls: { success: `${SITE_URL}?pedido=ok`, pending: `${SITE_URL}?pedido=pendente`, failure: `${SITE_URL}?pedido=erro` },
      auto_return: "approved",
      // Pix do Mercado Pago: some cartão, boleto e saldo; fica só o Pix.
      payment_methods: mpPix ? { excluded_payment_types: [{ id: "credit_card" }, { id: "debit_card" }, { id: "ticket" }, { id: "atm" }] } : undefined,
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
