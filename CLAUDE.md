# Financeiro Solano (orçamento pessoal da família)

Responda em português, passo a passo e sem jargão. Uso pessoal do Solano: previsto × realizado, extratos do Itaú e do
BB, faturas dos cartões (Infinite e Altus), investimentos, IR e contracheques da SEF-MG.
É separado do LIVRO_CAIXA_TAMARA (objetivos diferentes); não misture os dois.

Trabalho no PC: ver bicalho743/meu-enxoval-em-dia/docs/CLAUDE-NO-PC.md (guia de migração para o Claude Code do PC Windows "Notebook_Solano").

## Tipo e ids
- **Site** de um arquivo só (`index.html`, HTML + JavaScript, sem build), instalável no celular como app
  (`manifest.webmanifest`, `sw.js`, `icones/`).
- Publicação: **GitHub Pages** em https://bicalho743.github.io/Financeiro_Solano/ (sai sozinho a cada push na `main`).
- Supabase: **banco do Candeia CRM** (`zottntimhhsgwsgtvguz`), dividido com o CRM e o livro-caixa da Tâmara. O que é deste app começa com
  `fin_` (tabelas) e `fin-` (funções). Login com Google; dados em `fin_livro_caixa` (chave `financeiro-solano:v1`, JSON inteiro em `valor`),
  cópia diária em `fin_livro_caixa_backup`, avisos do celular em `fin_notificacoes`. Estrutura: `supabase/banco-crm.sql`.
  Funções: `fin-cotacoes`, `fin-resumo-whatsapp`, `fin-notificacao`, `fin-kiwify-webhook` (grava em `validacao.vendas`).
  Nunca mexer daqui nas tabelas sem prefixo: são do CRM.
- Banco antigo (`cxdbrmjrwusgzikfyugf`): só para voltar atrás. O app lê dele na primeira entrada (`trazerDoAntigo`).
- Não tem bundle, loja, Codemagic, Expo, RevenueCat nem Render.

## Regras do código
- **Toda mudança sobe `const BUILD`** (no topo do script). Os dados guardam o BUILD; uma aba antiga aberta no celular
  recarrega sozinha em vez de gravar por cima. Nunca diminuir o BUILD.
- Mudança que altera dados salvos: migração em `migrar()` que roda uma vez (com marca em `dados`).
- Conferir antes de publicar: extrair o maior `<script>` e rodar `node --check`; abrir no Playwright em 390 px
  (celular) e 1366 px (computador) com o Supabase simulado (dados de teste), sem erros na página.
- Trabalhe numa branch e leve para a `main` por PR (squash), como nos PRs anteriores.

## O que não entra neste repositório
- Valores, saldos, números de conta ou de cartão, nomes de outras pessoas e endereços: nem no código, nem aqui, nem no texto de PR ou
  commit. Exemplo e teste usam números inventados. O que é da pessoa fica nos dados salvos na nuvem.
- Os finais dos cartões vêm dos lançamentos (`finaisCartao`); a conta da Tâmara, de `dados.contaTamara` (só dígitos, sem o verificador).

## Onde paramos (29/12/2026)
- **BUILD 72:** Investimentos, Posição: clicar numa classe da rosca "Alocação da carteira" (fatia ou legenda) abre Renda fixa ou Renda variável
  só com ela (`ui.invCl`, `filtroCl`); os cartões do topo somam só essa classe. Botões Todas / classe nas duas abas; trocar de aba limpa o filtro.

## Onde paramos (27/12/2026)
- **BUILD 71:** celular sem corte à direita. Grade com valor sem quebra usa `minmax(0,1fr)`: um cartão mais largo que a tela alarga a página e, no
  Android, corta o menu de baixo. Previsão do mês vira cartões e Lançamentos põe o nome inteiro em cima (só CSS, até 700 e 480 px).
  Conferir em 300, 339 (celular dele), 360 e 412 px.
- **BUILD 70:** a Visão geral abre com o bloco `mesGasto` (mês, Gastou e onde, por categoria). Usa o mesmo `entSai` do Gastou da faixa e de
  Lançamentos: as linhas somam o total. A faixa Saldo / A receber / A pagar / Sobra cabe na largura do celular (`minmax(0,1fr)`; antes a
  segunda coluna saía cortada, sem rolagem para o lado).

## Onde paramos (25/12/2026)
- **BUILD 69:** o app não traz mais nada preenchido no código (previsto, viagens, cartões, titular do IR): tudo vem dos dados salvos. As migrações 13, 14,
  23 e 27 a 29 eram acertos de uma vez só e viraram só troca de número. Cópia de segurança anterior a 22/12/2026 volta sem esses acertos.

## Onde paramos (24/12/2026)
- **BUILD 68: mudança para o banco do CRM** (para sair do plano pago do Supabase). Na primeira entrada, `trazerDoAntigo` copia os dados do banco
  antigo com o login que já está no aparelho, confere e marca o antigo com o BUILD 68 (as abas velhas recarregam). Sem o login antigo no aparelho,
  avisa e **não grava nada** (`nuvemLida`). `buscarNotificacoes` lê a fila nova e a antiga até o MacroDroid mudar de endereço.
- O login fica em `financeiro-solano-login` (o livro-caixa usa o mesmo banco e o mesmo endereço github.io; com o nome padrão um derrubaria o outro).
- Para voltar ao banco antigo: publicar um BUILD novo, maior que o atual, apontando para ele.

## Onde paramos (22/12/2026)
- **BUILD 67 (PR #33):** extrato pelo **Compartilhar** do Android. O app instalado aparece na lista (`share_target` no
  manifesto); `sw.js` (cache `financeiro-v2`) guarda os arquivos em `financeiro-compartilhado` e abre `./?compartilhado=1`;
  `lerCompartilhados` importa pelo caminho do botão Importar (só com login; sem login guarda e avisa). Funciona no
  "Compartilhar", não no "Abrir com". Pode ser preciso **reinstalar o app uma vez** no celular para o Android ver a mudança.
  Falta o teste real no celular do CEO.
- **BUILD 66:** cheque especial (BB, Santander) e empréstimo-ponte **não são gasto nem dívida**: é adiantamento, o custo é só o IOF/juros.
  Bloco próprio na Previsão do mês (`BLOCO_ADIANT`, `ehAdiant`), fora do "Já pago" e do gasto por grupo da planilha; segue no A pagar
  (o resultado não muda). Passar para o próximo mês não copia mais o valor.
- **BUILD 65:** "Exportar previsões (.xlsx)" sai formatado e com fórmulas (`montarPrevisoesXLSX`, ExcelJS baixado só ao exportar;
  o SheetJS do app não grava cores). Resumo e totais são fórmulas; saldo do mês futuro puxa o resultado do mês anterior. Conferir
  recalculando no LibreOffice: tem que bater com `totaisPrev`. A exportação de Lançamentos não mudou (formato de colar na planilha).
- **BUILD 64:** Pix da conta BB da **Tâmara** chega pelo mesmo celular. O aviso que se
  conhece ("Pix de R$ … enviado da conta Corrente para …") não diz a conta. Então: botão **Tâmara** nas linhas do BB vindas do celular (`passarTamara`),
  pergunta depois de importar o extrato do BB para as que ele não trouxe (`perguntarTamara`) e, se o aviso trouxer o número guardado em `dados.contaTamara`, passa
  sozinho. Sai daqui e vai pela fila `dados.paraTamara` (`enviarTamara`) para a função `do-solano` no Supabase dela, que
  confere o login do Solano. O texto do aviso do BB fica em `l.celTxt` até o extrato conferir (para ver se dá para separar sozinho).
- **BUILD 63:** linhas de fatura (Infinite, Altus) na Previsão do mês usam o valor real da fatura (`syncFaturasPrev`), não a cópia
  do mês anterior. Do mês atual até a fatura aberta hoje; depois disso fica o valor copiado. Altus em duas linhas: "Kwid" = categoria
  Aluguel Mobi (+ Férias / viagem se a linha disser "viagem"); a outra = o resto. Paga não muda; valor digitado fica
  (`x.fatMan`) até apagar o campo. "venc. DD/MM" acompanha o mês.
- **BUILD 62:** `gravarFuturos` ligava agendamento a linha de outra conta só pelo valor parecido (Cemig → "Tâmara – pessoal",
  TIM → IPTU). Agora a categoria do débito tem que bater com a da linha (`mesmaConta`; boleto sem nome segue pelo valor), e linha
  automática (`x.auto`) não é ligada.
- **BUILD 61:** a classificação que vale é a de **Lançamentos**. Na Previsão do mês cada linha mostra a categoria (mesma lista
  de Lançamentos, `catPrev`); a linha paga usa a categoria do lançamento que a pagou (`catsDosLancamentos`: baixa ligada,
  agendamento, valor exato/nome) e só se troca em Lançamentos. Linha sem lançamento: categoria escolhida (`x.catSel`) ou pelo
  nome. `x.grupo` antigo só vale sem categoria. `baixarPrevistos` não troca mais a categoria já definida no lançamento (só
  "Sem categoria" ou boleto genérico). Fatura e cheque especial seguem no bloco Financiamento e dívidas (são contas a pagar).

## Como funciona (resumo)
- **Fluxo projetado:** a partir de outubro `estenderFluxo` cria os 12 meses do ano seguinte. Contracheque em PDF preenche o Fluxo
  (`fluxoDoContracheque`): Salário do mês seguinte = líquido + consignado − 1/3 de férias; o 1/3 vai para Férias; 13º em dezembro.
- **Extrato do Itaú:** só risca o lado (saída/entrada) que o extrato traz (`cobre`). PDF novo: `lerExtratoItauNovoPDF`, com o sinal do
  saldo descoberto pela conta (`sinalSaldosItauNovo`); o que já veio no modelo antigo casa pela data real e pelo valor.
- **Cartão na Previsão:** compra no cartão da categoria abate o A pagar das linhas que acompanham o gasto (`gastoCartaoMes`), sem entrar no Pago.
- **Baixa na Previsão:** `mesmaExt` (mesmo valor e nome sem os números) e `baixarPrevistos` a cada `render`; prefere a linha com o nome (`casaNome`).
  A Previsão não acompanha sozinha todos os gastos variáveis (decisão de 08/11/2026): só as linhas "(média)" e as ligadas ao extrato.
- **Compra no cartão da Tâmara:** avisa no mesmo celular. `fin-notificacao` confere o final na tabela `lct_cartoes` e manda direto para
  `lct_pendentes` (livro-caixa dela); não entra na fila daqui nem no Altus.
- **Celular:** MacroDroid → `fin-notificacao` → `fin_notificacoes` → `buscarNotificacoes` (só grava depois de `aplicarDados`). `lerNotificacao`
  entende o texto; o que não entende é relido a cada abertura. Extrato e fatura conferem pelo valor e pela data (até 4 dias).
- **Saldo:** lançamento manual do BB/Santander abate o saldo do extrato até o débito chegar (`manuaisForaDoExtrato`). A estratégia "10 dias
  sem juros" conta o 13º ainda não recebido (`previsto13`, data em `dados.data13`).
- **Tecnologia:** `TERMOS_TEC` manda esses gastos para a categoria `CAT_TEC`.
