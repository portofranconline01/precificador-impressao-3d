// Recebe o aviso do Mercado Pago e atualiza o pedido. Confere o valor pago antes de marcar como pago.
import { createClient } from "npm:@supabase/supabase-js@2";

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
  const { data: order } = await supabase.from("pedidos").select("total").eq("id", pay.external_reference).single();
  let status: string = pay.status;
  if (pay.status === "approved") {
    status = order && Math.abs(Number(pay.transaction_amount) - Number(order.total)) < 0.01 ? "pago" : "valor divergente";
  }
  await supabase.from("pedidos").update({ status, mp_payment_id: String(pay.id) }).eq("id", pay.external_reference);
  return new Response("ok", { status: 200 });
});
