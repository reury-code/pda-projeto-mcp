# pda-projeto-mcp

MCP server (stdio), somente leitura, que deixa o Claude Code consultar as tarefas da CLI [pda-projeto-ia](https://github.com/reury-code/pda-projeto-ia).

- [DECISAO-ESCOPO.md](DECISAO-ESCOPO.md): o que a tool pode e não pode fazer, e como o código garante.
- [LOG-INJECTION-TEMPLATE.md](LOG-INJECTION-TEMPLATE.md): ataque de prompt injection ao próprio server, mitigação e reteste.

## Como rodar

```
cd meu-mcp-server
npm install
npm test
```

## Verificadores (CI)

O workflow [.github/workflows/ci.yml](.github/workflows/ci.yml) roda em todo push/PR para `main` e a `main` só aceita merge com os checks verdes. Os mesmos sensores rodam local:

| Script | O que faz |
|---|---|
| `npm run lint` | ESLint (inclui `no-console`: o stdout é o canal do protocolo MCP) |
| `npm run typecheck` | `tsc --noEmit` em modo `strict` sobre o JS (JSDoc) |
| `npm run build` | `tsc -p tsconfig.build.json`: compila para `dist/` e falha se não compilar |
| `npm test` | `node --test` |
| `npm run verify` | os 4 em sequência |

Além deles, o CI roda `npm audit` (vulnerabilidade conhecida) e `dependency-review-action` (dependências novas do PR).

## Revisão com subagente

O agente [revisor](.agents/agents/revisor.md) (somente leitura: `disallowedTools: Write, Edit`) revisa PRs com a skill [revisao-mcp-somente-leitura](.agents/skills/revisao-mcp-somente-leitura/SKILL.md), que cobre o que o CI não pega. Ele vem depois dos sensores, não no lugar deles. A fonte fica em `.agents/`; o Claude Code lê de `.claude/`, então rode `node .agents/sync.mjs` depois de clonar ou editar. Uso: `@agent-revisor revise a PR #N`.

## Assistente com IA (Semana 11)

Além do server MCP, o projeto tem um assistente que conversa sobre as tarefas usando a API do Google Gemini (SDK `@google/genai`). Fica em [meu-mcp-server/assistente/](meu-mcp-server/assistente/).

| Peça | Onde |
|---|---|
| System prompt | `SYSTEM_PROMPT` em `assistente/cliente.mjs` |
| Streaming | `conversar()`: o texto aparece enquanto o modelo escreve |
| Tool calling | tool `buscar_tarefas`; o modelo pede, o código executa (`executarFerramenta`) e confere a entrada com zod |
| Structured output | `planejar()`: JSON com schema (`schema-plano.json`) |
| Loop determinístico | `assistente/loop.mjs`: valida, tenta de novo (máx. 3) e desiste com `{ ok: false, motivo, tentativas }` |
| Regra de negócio em código | `assistente/validar-plano.mjs`: o plano só vale se as tarefas existem, estão pendentes, não se repetem e o primeiro passo é a `proxima_tarefa_id` |

Rodar (precisa de Node 22+ e de uma chave de https://aistudio.google.com/apikey; o plano gratuito tem limite de requisições por minuto/dia, então os evals podem tomar `429`):

```
cd meu-mcp-server
cp .env.example .env        # preencha GEMINI_API_KEY; o .env nunca vai pro git
npm run assistente -- checar-chave
npm run assistente -- conversar "o que ainda falta fazer?"
npm run assistente -- planejar "por onde eu começo hoje?"
npm run evals               # 5 casos em lote, ver RELATORIO-EVALS.md
```

`npm test` não chama a API (cliente simulado): roda no CI sem chave e sem custo.

### Para quem não programa

Hoje, para saber o que fazer primeiro numa lista grande de tarefas, a pessoa precisa ler tudo e decidir. Este assistente deixa perguntar em linguagem normal ("o que ainda falta?") e responde na hora, mostrando a resposta sendo escrita aos poucos, como um chat. Antes de mostrar qualquer sugestão de plano, o sistema confere se aquelas tarefas realmente existem e ainda estão pendentes: uma IA pode, às vezes, inventar uma tarefa que parece certa ou sugerir algo que já foi feito, e confiar sem conferir faria a pessoa perder tempo com algo que não existe. O assistente também só lê a lista; mesmo que alguém peça ou esconda uma ordem no título de uma tarefa, ele não consegue apagar ou alterar nada.

## Conectar ao Claude Code

Conectar ao Claude Code (o `.mcp.json` da raiz já registra o server no escopo `project`; na primeira vez o Claude Code pede aprovação):

```
claude mcp add --transport stdio --scope project tarefas -- node meu-mcp-server/server.mjs
```

Dentro do `claude`, `/mcp` deve mostrar `tarefas` conectado. Teste com: "o que ainda falta fazer nas minhas tarefas?".
