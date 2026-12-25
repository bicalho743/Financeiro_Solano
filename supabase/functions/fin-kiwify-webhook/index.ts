// Recebe webhooks da Kiwify e grava em validacao.vendas (sem dados pessoais em claro).
// Segurança: a Kiwify assina o corpo com HMAC-SHA1 usando o token do webhook e envia em ?signature=.
// O token fica no secret KIWIFY_WEBHOOK_TOKEN (cadastrado no painel do Supabase).
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const TOKEN = Deno.env.get("KIWIFY_WEBHOOK_TOKEN") ?? "";

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function hmacSha1(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)));
}
async function sha256(v: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))); }
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

// Kiwify envia valores em centavos (ex.: 4990). Aceita também "49.90".
function money(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  if (/^-?\d+$/.test(s)) return Number(s) / 100;
  const n = Number(s.replace(",", "."));
  return isNaN(n) ? null : n;
}
const STATUS: Record<string, string> = { paid: "aprovado", approved: "aprovado", refunded: "reembolsado", chargedback: "chargeback", waiting_payment: "pendente", refused: "recusado" };

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok", { status: 200 });
  const raw = await req.text();
  if (!TOKEN) return new Response(JSON.stringify({ error: "token não configurado" }), { status: 503 });
  const sig = new URL(req.url).searchParams.get("signature") ?? "";
  if (!sig || !safeEq(sig.toLowerCase(), await hmacSha1(TOKEN, raw))) return new Response(JSON.stringify({ error: "assinatura inválida" }), { status: 401 });

  let b: any;
  try { b = JSON.parse(raw); } catch { return new Response(JSON.stringify({ error: "json inválido" }), { status: 400 }); }

  const orderId = String(b.order_id ?? b.order_ref ?? "");
  if (!orderId) return new Response(JSON.stringify({ error: "sem order_id" }), { status: 400 });
  const prod = b.Product ?? {};
  const com = b.Commissions ?? {};
  const tp = b.TrackingParameters ?? {};
  const email = String(b.Customer?.email ?? "").trim().toLowerCase();
  const status = STATUS[String(b.order_status ?? "").toLowerCase()] ?? String(b.order_status ?? b.webhook_event_type ?? "desconhecido");

  // guarda o payload sem os dados do cliente
  const { Customer: _c, ...semCliente } = b;

  const kiwifyProductId = String(prod.product_id ?? "");
  const [match] = await sql`select id from validacao.produtos where ${kiwifyProductId} = any(kiwify_product_ids) limit 1`;

  await sql`
    insert into validacao.vendas (pedido_id, item_id, fonte, produto_id, produto_nome, status, valor_bruto, valor_liquido, metodo,
      utm_source, utm_medium, utm_campaign, utm_content, utm_term, cliente_hash, aprovado_em, payload)
    values (${orderId}, ${kiwifyProductId}, 'kiwify', ${match?.id ?? null}, ${prod.product_name ?? null}, ${status},
      ${money(com.charge_amount ?? com.product_base_price)}, ${money(com.my_commission)}, ${b.payment_method ?? null},
      ${tp.utm_source ?? null}, ${tp.utm_medium ?? null}, ${tp.utm_campaign ?? null}, ${tp.utm_content ?? null}, ${tp.utm_term ?? null},
      ${email ? await sha256(email) : null}, ${b.approved_date ?? null}, ${sql.json(semCliente)})
    on conflict (pedido_id, item_id) do update set status = excluded.status, valor_bruto = excluded.valor_bruto,
      valor_liquido = excluded.valor_liquido, aprovado_em = coalesce(excluded.aprovado_em, validacao.vendas.aprovado_em),
      produto_id = coalesce(excluded.produto_id, validacao.vendas.produto_id), payload = excluded.payload, recebido_em = now()`;

  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
