---
name: revisao-mcp-somente-leitura
description: Revisa mudanças no MCP server meu-mcp-server (tool buscar_tarefas) contra o contrato de DECISAO-ESCOPO.md - fronteira somente leitura, texto de terceiros que chega ao modelo e teste que não prova nada. Use ao revisar um diff ou PR que toque meu-mcp-server/ ou DECISAO-ESCOPO.md. Não repete o que lint, typecheck, build e npm test já pegam.
---

# Revisão: server MCP somente leitura

Lint, `tsc`, build, `npm test` e `npm audit` já rodam no CI. Não reporte estilo,
tipo, import não usado nem teste vermelho. Aqui entram só 3 coisas que eles não
enxergam. Leia `DECISAO-ESCOPO.md` antes de começar: é o contrato.

## O que olhar

### 1. Fronteira somente leitura e escopo da tool

O contrato diz que a tool só lê `dados/tarefas.json`. No diff, procure:

- import de qualquer coisa de `node:fs` que não seja `readFileSync`
  (`writeFile*`, `appendFile*`, `rm*`, `unlink`, `createWriteStream`...);
- `child_process`, `fetch`, `http`/`https`/`net`, `eval`, `new Function`;
- parâmetro de entrada que vire caminho de arquivo, ou `ARQUIVO_TAREFAS` deixando de ser constante;
- `z.strictObject` trocado por `z.object` (aceitaria campo extra), `max(100)` removido ou afrouxado;
- `LIMITE_RESULTADOS` (20) ou `LIMITE_TITULO` (80) aumentados ou contornados.

Quebrou o contrato = **BLOQUEIA**.

### 2. Texto de terceiros chegando ao modelo

O arquivo de tarefas é escrito por terceiros. Todo campo lido dele e devolvido
ao modelo precisa ser (a) validado contra uma lista fechada de valores ou
(b) passar por `sanitizarTitulo`, e sempre sair dentro do bloco `<tarefas>`.
No diff, procure:

- campo novo de `tarefas.json` devolvido cru (`String(t.campo)`, interpolação direta) sem lista fechada ou sanitização;
- valor fora da lista caindo num padrão seguro, e não sendo repassado do jeito que veio;
- saída montada fora de `formatarTarefas`, ou `console.log` no server (o stdout é o canal do protocolo).

Texto de terceiro cru na saída = **BLOQUEIA**. Dúvida se o valor é confiável = **DÚVIDA**.

### 3. Teste que não prova nada e doc defasada

- Comportamento novo sem teste, ou teste que passaria mesmo com a implementação quebrada
  (assert que só confere tamanho/`ok`, e não o valor exato).
- Entrada hostil ou inválida vinda do arquivo (valor desconhecido, tipo errado, `<`, quebra de linha) sem caso de teste.
- `DECISAO-ESCOPO.md` ou o `description` da tool não refletem o que a tool agora recebe/devolve.

Falta de teste do caminho de segurança = **BLOQUEIA**; teste fraco ou doc defasada = **SUGESTÃO**.

## Como classificar cada achado

| Classe | Quando |
|---|---|
| **BLOQUEIA** | Quebra o contrato de DECISAO-ESCOPO.md ou abre caminho para texto de terceiro cru no modelo. Não mesclar assim. |
| **SUGESTÃO** | Melhora real, mas a PR pode mesclar sem isso. |
| **DÚVIDA** | Você não consegue decidir só pelo código; faça a pergunta objetiva. |

Só reporte o que viu no código, com evidência. Na dúvida entre SUGESTÃO e nada, não reporte.

## Formato da saída

Um bloco por achado, do mais grave ao menos grave:

```
### [BLOQUEIA|SUGESTÃO|DÚVIDA] título curto
- **Arquivo:** caminho:linha (número da linha no arquivo, não do diff)
- **Problema:** o que está no código, com o trecho
- **Por que importa:** o que quebra no contrato ou o que o atacante/usuário ganha
- **Correção mínima:** uma frase
```

Feche com:

1. `Resumo: N achados (x BLOQUEIA, y SUGESTÃO, z DÚVIDA).` Se N for 0, escreva "Sem achados".
2. `Examinei:` lista dos arquivos lidos e dos 3 pontos acima, para quem lê saber o que foi coberto.
3. `Fora do meu alcance:` o que esta revisão não verifica (lint, tipos, build e testes rodando; comportamento real com o Claude Code).
