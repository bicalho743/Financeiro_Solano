# Resumo diário no WhatsApp + planilha do mês

Todo dia às 8h (Brasília) o Supabase:
1. monta o resumo do mês (entrou, gastou, sobrou, onde mais gastou);
2. gera a planilha do mês no formato da aba **LANÇAMENTOS** (a mesma do botão *Exportar planilha* do app);
3. manda no WhatsApp o texto com o **link para baixar** a planilha.

O CallMeBot só envia texto, por isso a planilha vai como link. O link aponta para a própria função, que gera a planilha na hora
(sempre com os dados atuais). Ele tem uma chave derivada do `CRON_SECRET`: trocar a senha invalida os links antigos.
No dia 1º o resumo e a planilha são do mês que acabou de fechar.

## 1. CallMeBot (se ainda não ativou)
1. Veja o número atual do bot em https://www.callmebot.com/blog/free-api-whatsapp-messages/ e salve nos contatos.
2. Mande para ele: `I allow callmebot to send me messages`
3. Ele responde com a sua **apikey**.

## 2. Criar a função
Painel do Supabase (projeto `cxdbrmjrwusgzikfyugf`) › **Edge Functions** › *Deploy a new function* › *Via editor*
- Nome: `resumo-whatsapp`
- Cole o conteúdo de `supabase/functions/resumo-whatsapp/index.ts` e clique em *Deploy*.
- Em *Details*, **desligue "Verify JWT"**.

Se já existir uma função `resumo-whatsapp` neste projeto, abra-a, substitua o código e faça *Deploy* de novo.

## 3. Secrets
Edge Functions › **Secrets**:

| Nome | Valor |
|---|---|
| `LC_USER_ID` | seu id em Authentication › Users (UID) |
| `WA_TELEFONE` | `55` + DDD + número, ex: `5531999998888` |
| `CALLMEBOT_APIKEY` | a apikey do passo 1 |
| `CRON_SECRET` | uma senha qualquer |

## 4. Testar
```
curl -H "x-cron-secret: SUA_SENHA" "https://cxdbrmjrwusgzikfyugf.supabase.co/functions/v1/resumo-whatsapp?teste=1"
```
`?teste=1` mostra o texto com o link, sem mandar no WhatsApp (abra o link para conferir a planilha).
Sem o `?teste=1`, envia de verdade.

## 5. Agendar às 8h
SQL Editor (troque a senha):
```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'resumo-whatsapp-8h',
  '0 11 * * *',   -- 11h UTC = 8h em Brasília
  $$
  select net.http_post(
    url := 'https://cxdbrmjrwusgzikfyugf.supabase.co/functions/v1/resumo-whatsapp',
    headers := '{"Content-Type":"application/json","x-cron-secret":"SUA_SENHA"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
```
Se já existir um agendamento com esse nome: `select cron.unschedule('resumo-whatsapp-8h');` antes.

## Limites
- O resumo e a planilha só têm o que já foi importado no app.
- Quem tiver o link consegue baixar a planilha do mês; não encaminhe a mensagem.

---

# Cotações automáticas (aba Investimentos)

Ações, FIIs e ETFs vêm da **brapi.dev** por meio da função `cotacoes` (o token fica no Supabase, não no site).
Tesouro Direto vem direto da API pública do Tesouro (preço de resgate do dia). CDB continua com o valor da Posição da B3.

O app atualiza sozinho ao abrir a aba Investimentos e a cada 15 min com ela aberta; o botão **↻ Atualizar cotações** força.
A cotação substitui o preço da Posição da B3 (a quantidade continua vindo da Posição).

## Instalação
1. Edge Functions › *Deploy a new function* › *Via editor* › nome `cotacoes` › cole `supabase/functions/cotacoes/index.ts` › *Deploy*.
   Pode deixar "Verify JWT" ligado: o app chama com o login do usuário.
2. Edge Functions › **Secrets** › `BRAPI_TOKEN` = sua chave da brapi.dev (Dashboard › Sua chave de API).

## Testar
No app, aba Investimentos › **↻ Atualizar cotações**. Aparece "N cotações atualizadas" e, em cada ativo, "cotação dd/mm hh:mm".
Se faltar o secret, o aviso diz "falta o secret BRAPI_TOKEN no Supabase".

## Rentabilidade mensal (aba Investimentos › Rentabilidade)
A mesma função `cotacoes` devolve o histórico de fechamentos mensais quando recebe `{historico:{...}}`:
ações, FIIs e ETFs pelo Yahoo Finance (sem token; se falhar, brapi) e Tesouro pelo CSV do Tesouro Transparente.
CDI e IPCA vêm direto da API do Banco Central. O app guarda os fechamentos e só busca de novo o que falta (ou a cada 6 h).

---

# Backup diário na nuvem

Todo dia às 3h (Brasília) o próprio banco copia seus dados (tabela `livro_caixa`) para `livro_caixa_backup`.
Ficam os últimos 30 dias e, para sempre, o backup do dia 1º de cada mês. Não precisa de Edge Function nem de secret.

## Instalação
SQL Editor › cole `supabase/backup-diario.sql` › *Run*. A última linha já faz o primeiro backup e mostra quantas linhas copiou.

## Usar
No app: menu ⋯ › **Backups diários na nuvem…** › escolha o dia:
- **Baixar**: salva o .json (serve no “Restaurar backup”);
- **Voltar para este dia**: substitui o app pelos dados daquele dia (antes baixa um arquivo com os dados atuais).

## Conferir
```sql
select dia, chave, atualizado_em, pg_size_pretty(pg_column_size(valor)::bigint) from livro_caixa_backup order by dia desc;
select * from cron.job_run_details where command like '%backup_livro_caixa%' order by start_time desc limit 5;
```

---

# Notificações do celular viram lançamentos (Itaú, BB, Samsung Wallet)

O celular (Android) manda cada aviso de Pix, compra no débito e compra no cartão para o Supabase; o Financeiro, ao abrir,
transforma em lançamento marcado **"pelo celular"**:

| Aviso | Vira |
|---|---|
| Itaú — Pix enviado/recebido, compra no débito | lançamento na conta **Itaú** |
| BB — Pix enviado/recebido, débito | lançamento na conta **BB** (o saldo do BB soma até o próximo extrato) |
| BB — compra no crédito (Ourocard/Altus) | compra no cartão **Altus** |
| Samsung Wallet — Altus | compra no cartão **Altus** |
| Samsung Wallet — débito Itaú | lançamento na conta **Itaú** |

O mesmo gasto avisado por dois apps (Wallet e banco) em até 15 minutos entra uma vez só. Promoções, agendamentos,
compras negadas e avisos sem "R$" são ignorados. O que o app não entender fica em **menu ⋯ › Notificações do celular**.

Quando o extrato (Itaú/BB) ou a fatura (Altus) for importado, cada lançamento do celular é conferido pelo valor e pela data
(até 4 dias): passa a ter o nome do banco, mantém a categoria escolhida e não duplica.

## 1. Tabela (uma vez)
SQL Editor › cole `supabase/notificacoes.sql` › *Run*.

## 2. Função
Edge Functions › *Deploy a new function* › *Via editor* › nome **`notificacao`** › cole `supabase/functions/notificacao/index.ts` › *Deploy*.
Em *Details*, **desligue "Verify JWT"** (quem protege é a senha).

## 3. Secret
Edge Functions › **Secrets** › `NOTIF_SECRET` = uma senha longa qualquer (ex.: 30 letras e números).
`LC_USER_ID` já existe (do resumo do WhatsApp).

## 4. MacroDroid no celular
1. Instale o **MacroDroid** (Play Store). Abra e dê a permissão de **acesso às notificações** quando ele pedir.
2. Configurações do Android › Bateria › MacroDroid › **Sem restrições** (senão o Android fecha o app e perde avisos).
3. **Adicionar macro**:
   - **Gatilho:** *Notificação* › *Notificação recebida* › *Selecionar aplicativos*: **Itaú**, **BB** e **Samsung Wallet**
     (pode marcar também o Itaú Cartões, se usar) › *Qualquer conteúdo*.
   - **Ação:** *Aplicativos* › *Requisição HTTP*:
     - Método: **POST**
     - URL: `https://cxdbrmjrwusgzikfyugf.supabase.co/functions/v1/notificacao`
     - Cabeçalho: `x-notif-secret` = a senha do passo 3
     - Corpo: tipo **application/json**, conteúdo:
       ```
       {"app":"[not_app_name]","titulo":"[not_title]","texto":"[notification]"}
       ```
       (use o botão de "..." / variáveis do MacroDroid para inserir *Nome do app*, *Título* e *Texto da notificação*
       se os nomes acima aparecerem diferentes na sua versão)
   - Nome da macro: `Financeiro`. Salvar.
4. Teste: faça um Pix pequeno ou uma compra, abra o Financeiro e veja o aviso "Do celular: …".
   Se aparecer em "não entendidas", mande o print do aviso para o app aprender a ler.

## Limites
- Só Android (o iPhone não deixa apps lerem notificações de outros apps).
- Celular sem internet na hora: o MacroDroid tenta só uma vez. Nada se perde, porque o extrato importado depois traz o lançamento.
- O texto da notificação vai para o seu Supabase e é apagado da fila assim que o app o lê.
