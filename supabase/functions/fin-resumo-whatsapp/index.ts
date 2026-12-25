// Supabase Edge Function (Financeiro Solano): resumo diário no WhatsApp + planilha do mês para baixar.
// Todo dia: monta o texto do mês, gera o .xlsx no formato da aba LANÇAMENTOS, guarda no Storage
// e manda pelo CallMeBot o texto com o link (o CallMeBot só envia texto, não anexo).
// O link aponta para esta própria função (?planilha=AAAA-MM&k=...), que gera a planilha na hora:
// link curto, sem token JWT (que quebrava ao copiar) e sempre com os dados atuais.
//
// Secrets (Edge Functions › Secrets):
//   FIN_WA_TELEFONE   55 + DDD + número, ex: 5531999998888
//   FIN_CALLMEBOT_APIKEY  apikey do CallMeBot
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem nas Edge Functions.

import { createClient } from "npm:@supabase/supabase-js@2";
import * as XLSX from "npm:xlsx@0.18.5";

// Banco do CRM: o dono do app (pelo e-mail) e a senha do agendamento (sorteada no cofre) vêm do próprio banco, sem secret para digitar.
let DONO = "", SENHA = "";
async function prepararAcesso(sb: any) {
  if (DONO && SENHA) return;
  const [d, s] = await Promise.all([sb.rpc("app_dono", { p_app: "fin" }), sb.rpc("app_segredo_cron")]);
  if (d.error || s.error) throw new Error("banco indisponível");
  DONO = d.data || ""; SENHA = s.data || "";
}

type Pix = { data: string; de: string; para: string; tipo: string; valor: number; iof: number; total: number; obs?: string };
type Lanc = { data: string; hist: string; valor: number; categoria: string; origem?: string; doc?: string;
              tipo?: string; ignorado?: boolean };

const CHAVE = "financeiro-solano:v1";
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const MES_PL = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];

// ---- mesmas regras do index.html ----
const GRUPOS = [
    {g:"Receitas", cor:"#1E8A5F", cats:["Salário","13º salário","Rendimentos","Restituição IR","Reembolso e estorno","Outras receitas"]},
    {g:"Financiamento e dívidas", cor:"#7D3C98", cats:["Financiamento casa","Consignado","Consórcio","IOF e taxas","Previdência"]},
    {g:"Moradia", cor:"#5D6D2E", cats:["Luz (Cemig)","Água (Copasa)","Internet","IPTU","TV (Sky)","Celular (TIM)","Assinaturas","Manutenção da casa"]},
    {g:"Serviço doméstico", cor:"#9A6B00", cats:["Doméstica – salário","Doméstica – e-Social","Doméstica – transporte","Doméstica – provisão","Diarista / jardim / extras"]},
    {g:"Alimentação", cor:"#D35400", cats:["Supermercado","Padaria","Açougue","Sacolão / feira","Bar / restaurante","Almoço","Lanche"]},
    {g:"Educação", cor:"#1F6FB2", cats:["Escola","Material / passeios escola"]},
    {g:"Saúde", cor:"#B03A2E", cats:["Unimed","Farmácia","Saúde fora do plano"]},
    {g:"Transporte", cor:"#0B7A83", cats:["Uber / Localiza","Gasolina","IPVA / multas","Seguro auto","Manutenção do carro"]},
    {g:"Lazer e pessoal", cor:"#C2185B", cats:["Clube","Corrida","Passeios","Férias / viagem","Solano – pessoal","Tâmara – pessoal","Meninas","Pet","Vestuário"]},
    {g:"Transferências", cor:"#8D6E63", cats:["Transferências Tâmara"]},
    {g:"Fora dos cálculos", cor:"#95A5A6", cats:["Cartão de crédito","Aplicação e resgate","Transferência entre minhas contas"]},
    {g:"", cor:"#B0AEA6", cats:["Sem categoria"]}
  ];
const GRUPO_DE: Record<string, string> = {};
GRUPOS.forEach((x: any) => x.cats.forEach((c: string) => { GRUPO_DE[c] = x.g; }));
const CAT_ENTRE = "Transferência entre minhas contas";
const CATS_FORA = new Set(["Cartão de crédito", "Aplicação e resgate", CAT_ENTRE]);
const ENTRA_FORA = new Set(["Aplicação e resgate", CAT_ENTRE]);   // resgate e Pix de outra conta sua contam como entrada
const ehMov = (l: Lanc) => !CATS_FORA.has(l.categoria) || (l.valor > 0 && ENTRA_FORA.has(l.categoria));
const ehReceita = (c: string) => GRUPO_DE[c] === "Receitas";

// entradas e gastos por categoria, líquidos (estorno abate o gasto da própria categoria) — igual ao entSai do app
function entSai(ls: Lanc[]) {
  const liq: Record<string, number> = {};
  ls.forEach((l) => { const k = l.categoria === "Sem categoria" ? (l.valor > 0 ? "+" : "-") : l.categoria; liq[k] = (liq[k] || 0) + l.valor; });
  const ent: Record<string, number> = {}, sai: Record<string, number> = {};
  for (const k in liq) {
    const v = liq[k]; if (Math.abs(v) < 0.005) continue;
    if (k === "+") ent["Sem categoria"] = v;
    else if (k === "-") sai["Sem categoria"] = -v;
    else if (ehReceita(k) || (ENTRA_FORA.has(k) && v > 0)) ent[k] = v;
    else sai[k] = -v;
  }
  const soma = (o: Record<string, number>) => Object.values(o).reduce((s, x) => s + x, 0);
  return { ent, sai, tE: soma(ent), tS: soma(sai) };
}

// ---- formato da aba LANÇAMENTOS (igual ao botão "Exportar planilha" do app) ----
const MAPA_PLANILHA: Record<string, string> = {
    "bar/restaurante|":"Bar / restaurante","bar/restaurante|bar/restaurante":"Bar / restaurante",
    "bar/restaurante|almoço":"Almoço","bar/restaurante|lanche":"Lanche","bar/restaurante|supermercado":"Supermercado",
    "casa|assinaturas":"Assinaturas","casa|cemig":"Luz (Cemig)","casa|internet":"Internet","casa|iptu":"IPTU",
    "casa|iptu parcela":"IPTU","casa|manutenção":"Manutenção da casa","casa|diversos imprevisto":"Manutenção da casa",
    "casa|sky":"TV (Sky)","casa|tim":"Celular (TIM)","casa|água":"Água (Copasa)",
    "diversos|meninas":"Meninas","diversos|pet":"Pet","diversos|solano":"Solano – pessoal",
    "diversos|tâmara":"Tâmara – pessoal","diversos|vestuario":"Vestuário","diversos|vestuário":"Vestuário",
    "escola|":"Escola","escola|escola":"Escola","escola|material passeios":"Material / passeios escola",
    "escola|material/passeio":"Material / passeios escola",
    "financia_invest|empréstimo":"Consignado","financia_invest|financiamento casa":"Financiamento casa",
    "financiamento e dividas|consórcio":"Consórcio","financiamento e dividas|iof taxas":"IOF e taxas",
    "financiamento e dividas|empréstimo":"Consignado","investimento|previdencia":"Previdência",
    "lazer|clube":"Clube","lazer|corrida":"Corrida","lazer|férias":"Férias / viagem","lazer|passeios":"Passeios",
    "provisão|manutenção":"Manutenção da casa","provisão|férias":"Férias / viagem","provisão|vestuario":"Vestuário",
    "provisão|meninas":"Meninas",
    "saúde|extra":"Saúde fora do plano","saúde|farmacia":"Farmácia","saúde|farmácia":"Farmácia","saúde|unimed":"Unimed",
    "serviço doméstico|doméstica":"Doméstica – salário","serviço doméstico|esocial":"Doméstica – e-Social",
    "serviço doméstico|extras":"Diarista / jardim / extras","serviço doméstico|jardim":"Diarista / jardim / extras",
    "serviço doméstico|provisão":"Doméstica – provisão","serviço doméstico|transporte":"Doméstica – transporte",
    "supermercado|":"Supermercado","supermercado|supermercado":"Supermercado","supermercado|açougue":"Açougue",
    "supermercado|padaria":"Padaria","supermercado|sacolão":"Sacolão / feira","supermercado|bar/restaurante":"Bar / restaurante",
    "transporte|consórcio":"Consórcio","transporte|gasolina":"Gasolina","transporte|ipva":"IPVA / multas",
    "transporte|manutenção":"Manutenção do carro","transporte|seguro":"Seguro auto","transporte|uber/localiza":"Uber / Localiza"
  };
const CAT_PARA_PL: Record<string, [string, string]> = (() => {
  const m: Record<string, [string, string]> = {};
  Object.entries(MAPA_PLANILHA).forEach(([k, c]) => { const [g, sub] = k.split("|"); if (sub && !m[c]) m[c] = [g, sub]; });
  Object.assign(m, {
    "Supermercado": ["supermercado", "supermercado"], "IPTU": ["casa", "IPTU"], "Água (Copasa)": ["casa", "Água"],
    "Transferências Tâmara": ["diversos", "tâmara"],
    "Salário": ["receita", "salário"], "13º salário": ["receita", "13º salário"], "Rendimentos": ["receita", "rendimentos"],
    "Restituição IR": ["receita", "restituição IR"], "Reembolso e estorno": ["receita", "reembolso"], "Outras receitas": ["receita", "outras"],
    "Aplicação e resgate": ["investimento", "aplicação/resgate"], [CAT_ENTRE]: ["transferência", "entre contas"],
    "Cartão de crédito": ["cartão", "fatura"], "Sem categoria": ["", ""],
  });
  return m;
})();
const pareceBanco = (h: string) => /^(PIX|PAY|RSCSS|RSHOP|RSCCS|DEV PIX|REND|SISPAG|INT |DA |TED|DOC|COR |JUROS|DDA|SAQUE|FATURA|FINANC|CONTRB|TAR|ON |BOLETO|COMPRA|Pix -|Compra com)/i.test(h);
function bancoPL(l: Lanc) {
  const d = String(l.doc || "").trim();
  if (l.origem === "itau") return "itaú";
  if (l.origem === "bb") return "BB";
  if (l.origem === "cartao") return /infinite|altus|bb/i.test(d) ? d : "infinite";
  return d;
}
const tipoPL = (l: Lanc) => l.tipo || (l.data.slice(8, 10) === "01" && !pareceBanco(l.hist) ? "FIXO" : "VARIÁVEL");

function planilhaMes(ls: Lanc[], ym: string): Uint8Array {
  const doMes = ls.filter((l) => !l.ignorado && l.data.slice(0, 7) === ym).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const aoa: any[][] = [["◀  VOLTAR AO ÍNDICE"], [], ["", "  LANÇAMENTOS  —  EXTRATO DETALHADO"]];
  for (const l of doMes) {
    const [a, m, d] = l.data.split("-").map(Number);
    const [g, sub] = CAT_PARA_PL[l.categoria] || ["", String(l.categoria || "").toLowerCase()];
    aoa.push(["", Date.UTC(a, m - 1, d) / 864e5 + 25569, l.hist, l.valor, bancoPL(l), g, sub, tipoPL(l), MES_PL[m - 1]]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (let i = 4; i <= aoa.length; i++) {
    if (ws["B" + i]) ws["B" + i].z = "dd/mm/yyyy";
    if (ws["D" + i]) ws["D" + i].z = "#,##0.00_);[Red](#,##0.00)";
  }
  ws["!cols"] = [{ wch: 4 }, { wch: 12 }, { wch: 40 }, { wch: 12 }, { wch: 10 }, { wch: 20 }, { wch: 18 }, { wch: 10 }, { wch: 6 }];
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 2, c: 1 }, e: { r: 2, c: 8 } }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "LANÇAMENTOS");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

// ---- texto ----
const reais = (v: number) => "R$ " + Math.round(v).toLocaleString("pt-BR");
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
function hojeSP(): string { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()); }
// no dia 1º o mês corrente ainda está vazio: manda o fechamento do mês anterior
function mesDoResumo(hoje: string) {
  const [a, m, d] = hoje.split("-").map(Number);
  if (d > 1) return hoje.slice(0, 7);
  const p = new Date(Date.UTC(a, m - 2, 1)); return p.toISOString().slice(0, 7);
}

// ---- estratégia "10 dias sem juros" (plano salvo pelo app em dados.planoPix) ----
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSem = (d: string) => SEM[new Date(d + "T12:00:00Z").getUTCDay()] + " " + dm(d);
const reaisC = (v: number) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amanhaDe = (d: string) => new Date(Date.parse(d + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
function linhaPix(p: Pix): string {
  if (p.tipo === "iof") return "Deixe " + reaisC(p.valor) + " no " + p.para + ": IOF debitado nesse dia";
  if (p.tipo === "entra") return p.para + " entra no cheque especial (" + reaisC(p.valor) + "), sem Pix";
  if (p.tipo === "salario") return "Salário: " + (p.para === "BB" ? "zera o negativo do BB" : "Pix do BB para zerar o " + p.para) + " — " + reaisC(p.total);
  return "*Pix " + p.de + " → " + p.para + ": " + reaisC(p.total) + "*" + (p.iof ? " (inclui IOF " + reaisC(p.iof) + ")" : "");
}
function blocoCheque(plano: Pix[] | undefined, planoEm: string | undefined, hoje: string): string[] {
  if (!plano || !plano.length) return [];
  const amanha = amanhaDe(hoje);
  const hojeL = plano.filter((p) => p.data === hoje), amL = plano.filter((p) => p.data === amanha);
  const prox = plano.find((p) => p.data > amanha && (p.tipo === "pix" || p.tipo === "iof"));
  if (!hojeL.length && !amL.length && !prox) return [];
  const out = ["*Cheque especial · 10 dias*"];
  if (hojeL.length) { out.push("🔔 *HOJE (" + diaSem(hoje) + ")*"); hojeL.forEach((p) => out.push("• " + linhaPix(p) + (p.obs ? "\n  _" + p.obs + "_" : ""))); }
  if (amL.length) { out.push("Amanhã (" + diaSem(amanha) + ")"); amL.forEach((p) => out.push("• " + linhaPix(p))); }
  if (!hojeL.some((p) => p.tipo === "pix") && prox) out.push("Próximo: " + diaSem(prox.data) + " · " + linhaPix(prox).replace(/\*/g, ""));
  if (planoEm && planoEm < hoje) out.push("_plano de " + dm(planoEm) + ": abra o app para atualizar_");
  return out;
}

function montarTexto(ls: Lanc[], ym: string, hoje: string, link: string | null, nLinhas: number, cheque: string[] = []): string {
  const [a, m] = ym.split("-").map(Number);
  const diasMes = new Date(a, m, 0).getDate();
  const dia = ym === hoje.slice(0, 7) ? +hoje.slice(8, 10) : diasMes;
  const val = ls.filter((l) => !l.ignorado && ehMov(l));
  const doMes = val.filter((l) => l.data.slice(0, 7) === ym);
  const r = entSai(doMes);
  const linhas = ["*Financeiro · " + dm(hoje) + "*"];
  const ult = ls.reduce((mx, l) => (l.data <= hoje && l.data > mx ? l.data : mx), "");
  if (ult) {
    const x = entSai(val.filter((l) => l.data === ult));
    linhas.push("Último dia com lançamentos: " + dm(ult) + " — entrou " + reais(x.tE) + ", gastou " + reais(x.tS));
  }
  // Pix da estratégia do cheque especial logo no topo: é o que precisa ser feito hoje
  if (cheque.length) linhas.push("", ...cheque);
  const nome = MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1);
  linhas.push("", "*" + nome + "*" + (dia < diasMes ? " (dia " + dia + " de " + diasMes + ")" : ""));
  linhas.push("Entrou " + reais(r.tE));
  linhas.push("Gastou " + reais(r.tS));
  linhas.push((r.tE - r.tS < 0 ? "Faltou " : "Sobrou ") + reais(Math.abs(r.tE - r.tS)));
  const top = Object.entries(r.sai).sort((x, y) => y[1] - x[1]).slice(0, 5);
  if (top.length) { linhas.push("", "*Onde mais gastou*"); top.forEach(([c, v]) => linhas.push("• " + c + ": " + reais(v))); }
  const semCat = doMes.filter((l) => l.categoria === "Sem categoria").length;
  if (semCat) linhas.push("", "⚠️ " + semCat + " lançamento" + (semCat === 1 ? "" : "s") + " sem categoria");
  if (link) linhas.push("", "📊 Planilha do mês (" + nLinhas + " lançamentos, formato LANÇAMENTOS):", link);
  return linhas.join("\n");
}

// chave do link: HMAC do mês com o CRON_SECRET (só quem recebeu o link consegue baixar)
async function chaveLink(ym: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SENHA),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("planilha:" + ym)));
  return [...sig.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function lerValor(sb: any) {
  if (!DONO) throw new Error("o dono do app ainda não entrou");
  const { data, error } = await sb.from("fin_livro_caixa").select("valor")
    .eq("user_id", DONO).eq("chave", CHAVE).maybeSingle();
  if (error) throw error;
  return data ? data.valor : null;
}
async function lerDados(sb: any) {
  const v = await lerValor(sb);
  return v ? (v.lancamentos || []) as Lanc[] : null;
}

// O CallMeBot responde HTTP 200 mesmo quando falha (apikey inválida, número não ativado etc.):
// o erro vem só no corpo HTML. Por isso o corpo é conferido e devolvido.
async function enviarWhatsApp(texto: string): Promise<string> {
  const fone = (Deno.env.get("FIN_WA_TELEFONE") || "").replace(/\D/g, "");
  // o CallMeBot cadastra celular do Brasil do jeito que o WhatsApp guarda: em muitos DDDs, sem o 9 da frente.
  // Com o número de 13 dígitos (55 + DDD + 9 + 8), recusa a chave: nesse caso tenta de novo sem o 9.
  try { return await enviarPara(fone, texto); }
  catch (e) {
    if (!/^55\d{2}9\d{8}$/.test(fone) || !/apikey is invalid/i.test((e as Error).message)) throw e;
    return await enviarPara(fone.slice(0, 4) + fone.slice(5), texto);
  }
}
async function enviarPara(fone: string, texto: string): Promise<string> {
  const apikey = (Deno.env.get("FIN_CALLMEBOT_APIKEY") || "").trim();
  if (!fone || !apikey) throw new Error("faltam os secrets FIN_WA_TELEFONE e/ou FIN_CALLMEBOT_APIKEY");
  const url = "https://api.callmebot.com/whatsapp.php?phone=" + fone +
    "&text=" + encodeURIComponent(texto) + "&apikey=" + encodeURIComponent(apikey);
  const r = await fetch(url);
  const bruto = await r.text();
  const limpo = bruto.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ").trim();
  // o CallMeBot repete o texto enviado na resposta: tira esse eco para mostrar só o que ele disse
  const eco = texto.replace(/\s+/g, " ").trim();
  const fala = limpo.replace(eco, "(texto)").replace(/Text to send:[\s\S]*?(?=Message queued|Message sent|You will|ERROR|APIKey|Your Account|Your phone|\(texto\)|$)/i, "").slice(0, 600);
  console.log("CallMeBot", r.status, fala);
  // sucesso = "Message queued"; qualquer outra resposta é recusa
  if (!r.ok || !/queued|message sent/i.test(limpo))
    throw new Error("CallMeBot " + r.status + ": " + fala);
  return fala;
}

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY"))!);
    await prepararAcesso(sb);

    // download da planilha pelo link do WhatsApp
    const pl = q.get("planilha");
    if (pl) {
      if (!/^\d{4}-\d{2}$/.test(pl) || q.get("k") !== await chaveLink(pl)) return new Response("link inválido", { status: 403 });
      const ls = await lerDados(sb);
      if (!ls) return new Response("sem dados", { status: 404 });
      return new Response(planilhaMes(ls, pl), { headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": 'attachment; filename="lancamentos-' + pl + '.xlsx"' } });
    }

    // resumo diário (agendamento)
    if (!SENHA || req.headers.get("x-cron-secret") !== SENHA) return new Response("não autorizado", { status: 401 });
    const valor = await lerValor(sb);
    if (!valor) return new Response("sem dados", { status: 404 });
    const ls = (valor.lancamentos || []) as Lanc[];
    const hoje = hojeSP(), ym = mesDoResumo(hoje);
    const nLinhas = ls.filter((l) => !l.ignorado && l.data.slice(0, 7) === ym).length;
    const link = nLinhas ? Deno.env.get("SUPABASE_URL") + "/functions/v1/fin-resumo-whatsapp?planilha=" + ym + "&k=" + await chaveLink(ym) : null;

    // ?hoje=AAAA-MM-DD simula outro dia só para o bloco do cheque (teste)
    const hojeCq = /^\d{4}-\d{2}-\d{2}$/.test(q.get("hoje") || "") ? q.get("hoje")! : hoje;
    const cheque = blocoCheque(valor.planoPix as Pix[] | undefined, valor.planoPixEm, hojeCq);
    const texto = q.get("curto") === "1" ? "Teste do Financeiro: envio funcionando." : montarTexto(ls, ym, hoje, link, nLinhas, cheque);
    if (q.get("teste") === "1") return new Response(texto, { headers: { "content-type": "text/plain; charset=utf-8" } });
    // envio síncrono: a resposta mostra o que o CallMeBot disse (e o cron grava isso em net._http_response)
    const resp = await enviarWhatsApp(texto);
    return new Response("Enviado. CallMeBot: " + resp + "\n\n" + texto, { headers: { "content-type": "text/plain; charset=utf-8" } });
  } catch (e) {
    console.error(e);
    return new Response("erro: " + (e as Error).message, { status: 500 });
  }
});
