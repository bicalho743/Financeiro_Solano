// Supabase Edge Function (Financeiro Solano): recebe a notificação do celular (MacroDroid) e guarda na fila.
// O app lê a fila ao abrir, transforma em lançamento (Itaú, BB ou cartão Altus) e apaga.
// Aqui só se guarda o texto: quem entende a notificação é o app (index.html, lerNotificacao), assim
// melhorar a leitura não exige mexer nesta função.
//
// Secrets (Edge Functions › Secrets):
//   FIN_NOTIF_SECRET  senha qualquer, a mesma configurada no MacroDroid (cabeçalho x-notif-secret)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem nas Edge Functions.
// "Verify JWT" desligado (o MacroDroid não tem login; a senha protege).

import { createClient } from "npm:@supabase/supabase-js@2";

const corta = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// senha comparada sem atalho (não revela pelo tempo de resposta quantas letras acertou)
function igual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("use POST", { status: 405 });
  const senha = Deno.env.get("FIN_NOTIF_SECRET") || "";
  if (!igual(req.headers.get("x-notif-secret") || "", senha)) return new Response("senha errada", { status: 401 });

  // aceita JSON ({app, titulo, texto}) ou formulário (app=…&titulo=…&texto=…)
  let b: Record<string, unknown> = {};
  const tipo = req.headers.get("content-type") || "";
  try {
    if (tipo.includes("json")) b = await req.json();
    else { const f = new URLSearchParams(await req.text()); f.forEach((v, k) => { b[k] = v; }); }
  } catch { return new Response("corpo inválido", { status: 400 }); }

  const linha = { app: corta(b.app, 80), titulo: corta(b.titulo, 200), texto: corta(b.texto, 1000) };
  if (!linha.titulo && !linha.texto) return new Response("vazio", { status: 400 });
  // sem "R$" não é movimento de dinheiro (aviso de login, promoção…): nem guarda
  if (!/R\$\s*\d/.test(linha.titulo + " " + linha.texto)) return new Response("ignorada (sem valor)");

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: dono } = await sb.rpc("app_dono", { p_app: "fin" });
  if (!dono) return new Response("o dono do app ainda não entrou", { status: 503 });
  const { error } = await sb.from("fin_notificacoes").insert({ user_id: dono, ...linha });
  if (error) return new Response("erro: " + error.message, { status: 500 });
  return new Response("ok");
});
