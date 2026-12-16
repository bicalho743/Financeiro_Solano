# Financeiro Solano (orçamento pessoal da família)

Responda em português, passo a passo e sem jargão. Uso pessoal do Solano: previsto × realizado, extratos do Itaú e do
BB, faturas dos cartões (Infinite e Altus), investimentos, IR e contracheques da SEF-MG.
É separado do LIVRO_CAIXA_TAMARA (objetivos diferentes); não misture os dois.

Trabalho no PC: ver bicalho743/meu-enxoval-em-dia/docs/CLAUDE-NO-PC.md (guia de migração para o Claude Code do PC Windows "Notebook_Solano").

## Tipo e ids
- **Site** de um arquivo só (`index.html`, HTML + JavaScript, sem build), instalável no celular como app
  (`manifest.webmanifest`, `sw.js`, `icones/`).
- Publicação: **GitHub Pages** em https://bicalho743.github.io/Financeiro_Solano/ (sai sozinho a cada push na `main`).
- Supabase: projeto `cxdbrmjrwusgzikfyugf`; login com Google; dados na tabela `livro_caixa` (chave
  `financeiro-solano:v1`, JSON inteiro em `valor`) e backup diário em `livro_caixa_backup` (`supabase/backup-diario.sql`).
  Funções: `supabase/functions/cotacoes` (cotações da B3), `resumo-whatsapp` e `notificacao` (avisos do celular → tabela
  `notificacoes`, `supabase/notificacoes.sql`).
- Não tem bundle, loja, Codemagic, Expo, RevenueCat nem Render.

## Regras do código
- **Toda mudança sobe `const BUILD`** (no topo do script). Os dados guardam o BUILD; uma aba antiga aberta no celular
  recarrega sozinha em vez de gravar por cima. Nunca diminuir o BUILD.
- Mudança que altera dados salvos: migração em `migrar()` que roda uma vez (com marca em `dados`).
- Conferir antes de publicar: extrair o maior `<script>` e rodar `node --check`; abrir no Playwright em 390 px
  (celular) e 1366 px (computador) com o Supabase simulado (dados de teste), sem erros na página.
- Trabalhe numa branch e leve para a `main` por PR (squash), como nos PRs anteriores.

## Onde paramos (16/12/2026)
- **BUILD 60:** Fluxo projetado ganha 2027 (`estenderFluxo`, a partir de outubro: os 12 meses do ano seguinte com o
  valor do mesmo mês do ano anterior; quitação, estorno, pula parcela, venda, empréstimo recebido e férias ficam vazios).
  "Total ano" soma só o ano atual. Contracheque em PDF importado preenche o Fluxo (`fluxoDoContracheque`): Salário do
  mês seguinte = líquido + consignado − 1/3 de férias; linha Férias = o 1/3 (sem 1/3, a linha fica vazia nesse mês);
  13º na linha do 13º no próprio dezembro. A planilha histórica não mexe no Fluxo. Migração 27: previsto padrão de
  Salário volta a 31.000 (o 1/3 tinha sido digitado na Visão geral de fev/27 e foi para o padrão) e Férias fev/27 = 13.948,49.

## Onde paramos (15/12/2026)
- **BUILD 59:** extrato do Itaú baixado com filtro "só saídas" (sem entradas e sem SALDO DO DIA) riscava as entradas
  já gravadas no período (`riscarForaDoExtrato`), e o Itaú caiu para −36.873,70. Agora só risca o lado (saída/entrada)
  que o extrato traz (`cobre`, aviso "o extrato veio só com as saídas"). Migração 26: as 9 entradas do Itaú de 09 a
  14/12 (R$ 40.888,21: Pix Solano 15.157,51 e 25.000, resgate 420,59 etc.) voltaram.

## Onde paramos (14/12/2026)
- **BUILD 58:** linhas "(no mês)" também mostram "+ cartão" (compras no cartão da categoria no mês; só informativo,
  não muda A pagar nem Pago). Ex.: Candeia Tec é quase toda no cartão (Facebook Ads etc.), entra na fatura de janeiro.
- **BUILD 57:** nova categoria `CAT_TEC` "Solano – Investimento Candeia Tec" (Lazer e pessoal): tudo de tecnologia
  (`TERMOS_TEC`: Google, Facebook/Instagram, IA, nuvem, apps…). Migração 25: regras desses termos passam para ela e
  lançamentos de Solano – pessoal/Assinaturas/Sem categoria são reclassificados (IOF fica). Samsung, Dell e Apple
  (aparelhos) ficaram em Solano – pessoal.
- **BUILD 56:** compra no cartão da categoria no mês (ex.: açougue, meninas no Altus) abate o A pagar das linhas que
  acompanham o gasto (média e variáveis digitadas), sem entrar no Pago (sai na fatura do mês seguinte). `gastoCartaoMes`,
  campo `x.cartao`, etiqueta "+ cartão" embaixo do Pago; editar A pagar / ✓ contam o cartão.
- **BUILD 55:** pagamentos feitos não baixavam na Previsão do mês. Causa: o agendamento do Itaú traz o código do débito
  automático com mais dígitos que o lançamento debitado ("DA COPASA 0123…" × "DA COPASA 012…"), então `chaveExt` não
  batia, e `baixarPrevistos` só rodava ao importar. Agora: `mesmaExt` (mesmo valor e mesmo nome sem os números),
  `baixarPrevistos` roda em todo `render`; linha digitada sem agendamento (Pix José Adau, Cemig com valor diferente) dá
  baixa por nome no histórico + valor até 25% (só Contas a pagar do mês atual; fixos "Separado no início do mês" não);
  débito ligado pelo valor a conta de outro nome (IPTU 51,99 × TIM 51,99) baixa a linha que tem o nome (`casaNome`), e
  `gravarFuturos` prefere a linha com o nome. Migração 24: linhas "(média)"/"(no mês)" não ficam ligadas a agendamento.

## Onde paramos (11/12/2026)
- **No ar: BUILD 52** (PR #17, squash `9dc506d`; o merge pela API do GitHub dava erro 500, foi feito pelo git e a PR fechada
  com comentário). Na revisão entrou a trava `dadosAplicados`: `buscarNotificacoes` só grava depois de `aplicarDados`
  (antes, voltar ao app durante o carregamento gravava a lista quase vazia por cima da nuvem; testado no Playwright).
- **Supabase feito:** tabela `notificacoes` criada (RLS + 2 políticas) e função `notificacao` publicada (Verify JWT
  desligado). Sem o secret ela recusa tudo (401), conferido.
- **Celular feito (via adb):** MacroDroid Pro comprado pelo CEO (o erro "país" da Play Store era cache; limpo) e
  ativo; acesso a notificações ok; fora da economia de bateria. Macro **"Financeiro"**: Notificação recebida de BB,
  Personnalité (Itaú) e Samsung Wallet, texto contém `R$`, ignora em curso, sem disparos repetidos → POST
  `.../functions/v1/notificacao`, JSON `{"app":"[not_app_name]","titulo":"[not_title]","texto":"[notification]"}`,
  cabeçalho `x-notif-secret` com a senha (colada pelo CEO; não passa pelo Claude).
- **Senha feita e testada:** `NOTIF_SECRET` salvo no Supabase; "Testar ação" no MacroDroid → função respondeu **200**
  (o teste não tem "R$", então não grava nada; tabela segue vazia).
- **12/12 – BUILD 54 no ar (PRs #18 e #19): notificações funcionando de ponta a ponta.** 1º Pix real (R$ 20, Itaú)
  virou lançamento "PIX TRANSF ADENIZ −20 · pelo celular 09:13" (Solano – pessoal). Correções: app "Personnalité" =
  Itaú (53); e as "não entendidas" são relidas a cada abertura (54), porque uma aba antiga do BUILD 52 ainda aberta
  tinha jogado o Pix de volta lá. O Pix de R$ 89,98 de 11/12 (Itaú → BB) foi antes da macro: entra pelo extrato.
- Pendente sem pressa: uma notificação de 12/12 10:36 chegou (200) e foi ignorada pela regra (ex.: aviso
  de saldo/oferta); se faltar algum gasto, conferir.

## Onde paramos (10/12/2026)
- BUILD 52: notificações do celular (MacroDroid → função `notificacao` →
  tabela `notificacoes`) viram lançamentos "pelo celular" (`l.cel`): Itaú (Pix, débito), BB (Pix; crédito → Altus) e
  Samsung Wallet (Altus, débito Itaú). `lerNotificacao` entende o texto; `buscarNotificacoes` roda ao abrir/voltar ao app;
  extrato (`gravarLinhas`) e fatura (`conciliarCartao`) conferem pelo valor e data (até 4 dias) e tiram a marca; no BB o
  lançamento do celular abate o saldo como o manual (`manuaisForaDoExtrato`). Instalação: `supabase/LEIA-ME.md`.
- **No ar:** BUILD 51: "Saldo em conta" (`saldoTotalContas`) usa o mesmo saldo do painel dos bancos (com o lançamento
  manual fora do extrato). Previsão do mês tem "Exportar previsões (.xlsx)" (`exportarPrevisoes`: aba Resumo + uma por mês).
- BUILD 50: lançamento manual do BB/Santander (ex.: fatura paga hoje) abate o saldo do extrato do dia em
  diante até o extrato trazer o débito (mesmo valor, ou soma dos débitos de cartão do dia) — `manuaisForaDoExtrato`.
- BUILD 49. Estratégia "10 dias sem juros" conta o 13º ainda não recebido (`previsto13`): líquido do
  contracheque do 13º (ou linha "13º" das receitas esperadas) entra no BB na data de `dados.data13[ano]` (padrão 18/12;
  campo na janela da estratégia; vazio = não contar) e abate a dívida de quem a carrega. Migração versão 23: saldo do BB
  de 10/12/2026 passou de −3.045,83 para −13.222,86 (fatura Altus R$ 10.177,03 paga no BB, fora do extrato).

## Onde paramos (30/11/2026)
- **No ar:** BUILD 46. Extrato novo do Itaú: o PDF traz o saldo do dia sem o sinal; `sinalSaldosItauNovo` descobre o
  sinal pela conta (saldo anterior + lançamentos do dia). Reconhecimento nos dois sentidos: extrato no modelo antigo
  importado depois do PDF novo também casa pela data real e pelo valor (`gravarLinhas`, `cruza`).
- Celular: lançamentos em cartões (nome limpo sem "PIX TRANSF"/data colada, tipo embaixo, categoria colorida para trocar
  ali; tocar no nome abre o campo para corrigir). Computador sem mudança.

## Onde paramos (28/11/2026)
- **No ar:** BUILD 44: importa o extrato do Itaú em PDF no **modelo novo** (app Itaú/Personnalité: colunas Data |
  Lançamentos | Descrição | Valor | Saldo; `lerExtratoItauNovoPDF`). O tipo vira o prefixo antigo do histórico
  (`histItauNovo`: "PIX ENVIADO" → "PIX TRANSF …", boleto do BB → "INT PAG TIT BANCO 001 …"), o que já veio no modelo
  antigo casa pela data real e pelo valor (sem duplicar nem riscar) e os agendamentos religam às linhas da Previsão.
  Testado com os lançamentos reais de 27/10 a 25/11: 221 reconhecidos, 13 novos, nenhum riscado.

## Onde paramos antes (26/11/2026)
- **No ar:** BUILD 43 (25/11): consignado em folha entra no realizado e soma ao salário; sem o contracheque do mês,
  usa o último importado. Antes (13/11): abre como app no celular (barra de cima fixa, opções da seção à vista,
  barra de baixo com nomes curtos).
- **Decisão tomada (08/11):** a Previsão do mês NÃO acompanha sozinha todos os gastos variáveis (a tentativa foi
  desfeita a pedido); só as linhas "(média)" e as ligadas ao extrato.
- **Nada em andamento.** Pendências conhecidas: nenhuma.
