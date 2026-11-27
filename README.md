# Uma noite na Colheita · Fluxo AS-IS

Site interativo para a Colheita Distribuidora validar o fluxo AS-IS levantado pela Equipe Coentro (CITi · Discovery Enterprise). Em cada etapa o cliente marca **Faz sentido** ou **Não é bem assim** e comenta. As respostas ficam num Redis gratuito (Upstash) e a equipe lê tudo em `/#respostas`.

## Arquivos

| Arquivo | O que tem |
| --- | --- |
| `dados.js` | Todo o conteúdo: blocos, etapas, números, fontes e dores D1–D8, além da rodada de respostas. Para corrigir um texto, mexa só aqui. Passo a passo em `EDITAR.md`. |
| `index.html`, `estilo.css`, `app.js` | Página, visual e comportamento. |
| `api/feedback.js` | `POST` salva uma resposta. `GET ?ping=1` diz se o banco está ligado. `GET ?chave=...` lista as respostas. |
| `lib/redis.js` | Chamada REST do Upstash, sem dependências. |
| `tests/` | `npm test` testa a API com um Redis falso. |

## Publicar no Vercel

1. Suba esta pasta para um repositório novo no GitHub.
2. No Vercel: **Add New › Project**, importe o repositório. Framework Preset: **Other**. Não precisa de build.
3. Depois do primeiro deploy: **Storage › Create Database › Upstash for Redis** (plano gratuito) e conecte ao projeto. O Vercel cria `KV_REST_API_URL` e `KV_REST_API_TOKEN` sozinho.
4. Em **Settings › Environment Variables**, crie `RESULTS_KEY` com uma senha qualquer. É ela que abre a tela de respostas.
5. Faça **Redeploy** para as variáveis valerem.
6. Teste: `https://SEU-SITE.vercel.app/api/feedback?ping=1` deve responder `{"ok":true,"banco":true}`.

## Antes de mandar para o Alex

Em `dados.js`, troque `window.RODADA = 'equipe'` por `'cliente'` e faça o commit. O selo de rascunho some, e as respostas do cliente ficam separadas das da equipe.

## Como a equipe lê as respostas

Abra `https://SEU-SITE.vercel.app/#respostas`, digite a `RESULTS_KEY` e clique em **Ver**. A tela mostra o placar por etapa, os comentários com nome e função de quem escreveu, e um botão para baixar tudo em JSON. No topo, escolha a rodada (`equipe` ou `cliente`).

## Comportamento sem banco

Se o banco não estiver ligado (ou na prévia), a página continua funcionando: as respostas ficam guardadas no navegador da pessoa e são reenviadas quando o banco responder. Um aviso no canto da tela diz isso.
