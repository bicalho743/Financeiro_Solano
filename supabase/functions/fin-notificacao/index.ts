// Supabase Edge Function (Financeiro Solano): recebe a notificação do celular (MacroDroid) e guarda na fila.
// O app lê a fila ao abrir, transforma em lançamento (Itaú, BB ou cartão Altus) e apaga.
// Aqui só se guarda o texto: quem entende a notificação é o app (index.html, lerNotificacao), assim
// melhorar a leitura não exige mexer nesta função.
// Exceção: compra no cartão da Tâmara, que avisa neste mesmo celular. Os finais dela ficam na tabela lct_cartoes; o aviso
// vai direto para a fila do livro-caixa dela (lct_pendentes) e não passa pelo Financeiro.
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

// "Compra de R$ 0,00, realizada em LOJA às hh:mm do dia dd/mm, com cartão final 0000. Limite disponível: …"
const finalCartao = (t: string) => t.match(/\bfinal\s+(\d{4})\b/i)?.[1] ?? "";
export function compraCartao(titulo: string, texto: string, agora = new Date()) {
  const t = titulo + " | " + texto, final = finalCartao(t);
  const mv = t.match(/R\$\s*(\d[\d.]*,\d{2})/), abs = mv ? Number(mv[1].replace(/\./g, "").replace(",", ".")) : 0;
  if (!final || !(abs > 0)) return null;
  if (/negad|recusad|n[ãa]o (foi )?(autorizad|aprovad)|fatura/i.test(t)) return null; // não é compra feita
  const volta = /estorn|devol|cancelad/i.test(t);
  const m = texto.match(/realizada em\s+(.+?)\s+às\s+(\d{2}:\d{2})(?:\s+do dia\s+(\d{2})\/(\d{2}))?/i);
  const sp = new Date(agora.getTime() - 3 * 36e5).toISOString(); // horário de Brasília
  let data = sp.slice(0, 10);
  if (m?.[3]) {
    const ano = Number(data.slice(0, 4)), d = `${ano}-${m[4]}-${m[3]}`;
    data = d > data ? `${ano - 1}-${m[4]}-${m[3]}` : d; // aviso de 31/12 que chega em 01/01
  }
  const hora = m?.[2] ?? sp.slice(11, 16), hist = corta(m?.[1] ?? titulo, 60) || "Compra no cartão";
  // o que foge do modelo conhecido entra para ela conferir
  const revisar = !m || volta || !/compra/i.test(t);
  return { data, valor: volta ? abs : -abs, hist, revisar, chave: ["cartao", final, data, hora, abs.toFixed(2), hist.toUpperCase()].join("|") };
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
  const final = finalCartao(linha.titulo + " | " + linha.texto);
  if (final) {
    const { data: dela, error: e1 } = await sb.from("lct_cartoes").select("final").eq("final", final).maybeSingle();
    if (e1) console.error("lct_cartoes:", e1.message); // sem a lista, segue o caminho de sempre
    if (dela) {
      const c = compraCartao(linha.titulo, linha.texto);
      if (!c) return new Response("ignorada (não é compra)");
      const { data: donaLct } = await sb.rpc("app_dono", { p_app: "lct" });
      if (!donaLct) return new Response("a dona do livro-caixa ainda não entrou", { status: 503 });
      const { error: e2 } = await sb.from("lct_pendentes").upsert(
        { user_id: donaLct, ...c, origem: "cartao", titulo: linha.titulo, texto: linha.texto.slice(0, 500) },
        { onConflict: "user_id,chave", ignoreDuplicates: true });
      if (e2) return new Response("erro: " + e2.message, { status: 500 });
      return new Response("ok (livro-caixa)");
    }
  }
  const { data: dono } = await sb.rpc("app_dono", { p_app: "fin" });
  if (!dono) return new Response("o dono do app ainda não entrou", { status: 503 });
  const { error } = await sb.from("fin_notificacoes").insert({ user_id: dono, ...linha });
  if (error) return new Response("erro: " + error.message, { status: 500 });
  return new Response("ok");
});
