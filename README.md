# LoL Painel

> ## 🚀 Em produção: **[lol-painel.vercel.app](https://lol-painel.vercel.app)**
>
> Hospedado na Vercel. O acesso é com login: ainda não há cadastro aberto.

## Demonstração

![Passeio pelo painel: partidas, linha do tempo, análise, matchup e IA](docs/demo.gif)

<details>
<summary><strong>Ver as telas em tamanho maior</strong></summary>

### Painel: ranque, favoritos e últimas partidas

![Painel com ranque, favoritos por rota e últimas partidas](docs/painel.png)

### Partida: diferença de ouro, mortes, itens e objetivos

![Linha do tempo de uma partida](docs/linha-do-tempo.png)

### Matchup: qual favorito escolher contra o adversário

![Ranking dos favoritos contra o adversário da rota](docs/matchup.png)

### IA: conversa sobre o desempenho e memória do jogador

![Conversa com a IA e memória do jogador](docs/ia.png)

</details>

<sub>Jogadores, partidas, análise e conversa com a IA são fictícios, criados para a demonstração. As estatísticas do Matchup são do OP.GG.</sub>

## Funcionalidades

Painel pessoal de League of Legends com dados do OP.GG (via o servidor MCP público `https://mcp-api.op.gg/mcp`).

- **Painel** (`/`): ranque Solo/Flex, favoritos por rota, últimas 10 partidas e mais jogados.
- **Matchup** (`/matchup`): ranqueia seus favoritos da rota contra o adversário (taxa de vitória no confronto) e/ou com o aliado (sinergia), com estimativa combinada.
- **Favoritos** (`/favoritos`): campeões favoritos por rota (Top, Mid, ADC, Suporte), salvos no Postgres (Neon, via Vercel Marketplace).
- **Partidas** (`/partidas`): histórico salvo no banco (tabela `matches`) com o campo `analise` em Markdown; cada partida tem uma página de detalhe para revisar a análise. Partidas novas são gravadas ao abrir o Painel ou Partidas.
- **Seletor de campeão**: popup com busca, imagem e filtro por rota (dados de meta por rota do OP.GG).
- Todo o app fica atrás de login. Cada usuário (tabela `users`) tem a própria conta da Riot, favoritos e partidas.

## Rodar localmente

```bash
cp .env.example .env.local   # preencha AUTH_SECRET e RIOT_KEY
npm install
npm run dev
```

## Variáveis de ambiente

| Nome | Para quê |
|---|---|
| `AUTH_SECRET` | Assina o cookie de sessão (`openssl rand -hex 32`) |
| `RIOT_KEY` | API da Riot (timeline, jogadores, ao vivo) |
| `OPENAI_API_KEY` | Chat com IA (secret) |
| `OPENAI_MODEL` | Opcional: modelo do chat (padrão `gpt-6-luna`) |
| `DATABASE_URL` | Postgres (Neon). Criada pela integração; localmente: `vercel env pull` |

## Usuários

Ainda não há tela de cadastro: os usuários são inseridos direto no banco (tabela `users`, criada no primeiro acesso).

```bash
npm run usuario -- add <usuario> <senha> "Nome#TAG" [BR]   # cria o usuário
npm run usuario -- hash <senha>                            # só gera o hash, para um INSERT manual
npm run usuario -- senha <usuario> <nova-senha>
npm run usuario -- list
```

INSERT manual equivalente:

```sql
INSERT INTO users (username, password_hash, riot_game_name, riot_tag_line, riot_region)
VALUES ('usuario', '<saída do npm run usuario -- hash>', 'Nome', 'TAG', 'BR');
```

`favorites` e `matches` são separados pela coluna `username`; a chave das partidas é `(username, id)`, então dois usuários podem ter a mesma partida.

## IA no painel

- **IA** (`/ia`): conversa geral sobre o desempenho, e o painel “O que a IA sabe sobre você” (memória).
- **IA da partida** (`/partidas/<id>/ia`, botão “Conversar com a IA” e ícone IA nas listas): conversa sobre uma partida; a IA pode propor a análise, que você salva com “Salvar como análise”.
- OpenAI via AI SDK (`src/app/api/chat/route.ts`); as ferramentas são as mesmas do MCP (`src/lib/assistant.ts`). Conversas na tabela `chats`, uma por usuário e escopo.
- **Memória** (`player_memory`, `src/lib/memory.ts`): pontos fortes/fracos, preferências, objetivos e observações. Vai no prompt de toda conversa; a IA atualiza com `atualizar_memoria`, e “Nova conversa” resume a conversa na memória antes de apagar (se o resumo falhar, nada é apagado).

## MCP (análises no Claude Code)

O app expõe um servidor MCP em `/api/mcp` (Streamable HTTP). Cada usuário usa um token próprio e só enxerga os próprios dados.

```bash
npm run usuario -- token <usuario> "notebook"   # mostra o token uma única vez
npm run usuario -- tokens <usuario>             # lista (criação, último uso)
npm run usuario -- revogar <id>
```

No Claude Code do usuário:

```bash
claude mcp add --transport http --scope user lol-painel https://lol-painel.vercel.app/api/mcp --header "Authorization: Bearer <token>"
```

Ferramentas: `listar_partidas` (sincroniza com o OP.GG e filtra por fila / com ou sem análise), `detalhe_partida` (estatísticas, 10 jogadores com elo e linha do tempo da API da Riot, com todos os abates), `salvar_analise` (Markdown; vazio apaga), `favoritos`, `matchup`, `memoria` e `atualizar_memoria` (a mesma memória da IA do painel).

Os tokens ficam na tabela `api_tokens` (só o SHA-256). `src/app/api/mcp/route.ts` valida o token e roda o código do app dentro de `runAsUser`, então `requireUser()` devolve o dono do token em vez de ler o cookie.

## Como funciona

- `src/lib/opgg/client.ts` chama as ferramentas do MCP do OP.GG por JSON-RPC.
- `src/lib/opgg/parse.ts` converte o formato compacto que o OP.GG devolve em objetos.
- `src/lib/opgg/api.ts` define as consultas, com cache (`unstable_cache`): perfil/partidas 5 min, confrontos e sinergias 6 h, campeões 24 h.
- `src/lib/matchup.ts` monta o ranking. Estimativa combinada = vitória no confronto + vitória com o aliado − 50%; taxas com menos de 100 partidas não entram.
- `src/lib/favorites.ts` lê e grava os favoritos na tabela `favorites` (criada automaticamente no primeiro uso).
- `src/proxy.ts` exige sessão válida em todas as páginas, exceto `/login`; `src/lib/session.ts` (`requireUser`) carrega o usuário logado do banco e é a fonte do Riot ID em todo o app.

## Análises

```bash
npm run analise -- --user <usuario> list 15   # partidas salvas (com o ID); ou ANALISE_USER no .env.local
npm run analise -- set <id> analise.md  # grava a análise (Markdown)
npm run analise -- get <id>
npm run analise -- clear <id>
```

Limitação: o OP.GG só devolve as 10 duplas mais jogadas de cada campeão, então combinações raras aparecem como “sem dados”.
