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

## Conectar ao Claude Code

Conectar ao Claude Code (o `.mcp.json` da raiz já registra o server no escopo `project`; na primeira vez o Claude Code pede aprovação):

```
claude mcp add --transport stdio --scope project tarefas -- node meu-mcp-server/server.mjs
```

Dentro do `claude`, `/mcp` deve mostrar `tarefas` conectado. Teste com: "o que ainda falta fazer nas minhas tarefas?".
