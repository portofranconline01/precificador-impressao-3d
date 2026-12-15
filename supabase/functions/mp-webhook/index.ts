// Recebe o aviso do Mercado Pago e atualiza o pedido. Confere o valor pago antes de marcar como pago.
// Quando o pedido vira "pago" pela primeira vez, manda um aviso no WhatsApp (CallMeBot), se estiver configurado.
import { createClient } from "npm:@supabase/supabase-js@2";

const money = (value: number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Aviso de compra: CallMeBot envia a mensagem para o número do administrador.
// Secrets necessários: CALLMEBOT_PHONE (ex.: 5599999999999) e CALLMEBOT_KEY (chave recebida do CallMeBot).
async function avisarWhatsApp(order: { total: number; items: any[]; cliente: any }, id: string) {
  const phone = Deno.env.get("CALLMEBOT_PHONE");
  const key = Deno.env.get("CALLMEBOT_KEY");
  if (!phone || !key) return;
  const itens = (order.items || []).map((i) => `${i.quantity ?? 1}x ${i.title ?? i.id}`).join(", ");
  const text = `Nova compra paga! ${order.cliente?.nome ?? "Cliente"} - ${money(order.total)}\n${itens}\nPedido ${id.slice(0, 8)}`;
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) console.error("aviso WhatsApp falhou", res.status);
  } catch (error) {
    console.error("aviso WhatsApp falhou", error);
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  let paymentId: string | null = url.searchParams.get("data.id") ?? url.searchParams.get("id");
  if (!paymentId && req.method === "POST") {
    try { paymentId = (await req.json())?.data?.id ?? null; } catch { paymentId = null; }
  }
  if (!paymentId || !/^\d+$/.test(String(paymentId))) return new Response("ignorado", { status: 200 });

  // Quem informa o pagamento é o Mercado Pago; a confirmação é buscada direto na API dele.
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}` },
  });
  if (!res.ok) return new Response("tentar de novo", { status: 500 });
  const pay = await res.json();
  if (!pay.external_reference) return new Response("ok", { status: 200 });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: order } = await supabase
    .from("pedidos")
    .select("total, status, items, cliente")
    .eq("id", pay.external_reference)
    .single();
  let status: string = pay.status;
  if (pay.status === "approved") {
    status = order && Math.abs(Number(pay.transaction_amount) - Number(order.total)) < 0.01 ? "pago" : "valor divergente";
  }
  await supabase.from("pedidos").update({ status, mp_payment_id: String(pay.id) }).eq("id", pay.external_reference);

  // Avisa só na primeira vez que o pedido vira pago (o Mercado Pago pode reenviar o mesmo aviso).
  if (status === "pago" && order && order.status !== "pago") {
    await avisarWhatsApp(order, String(pay.external_reference));
  }
  return new Response("ok", { status: 200 });
});
