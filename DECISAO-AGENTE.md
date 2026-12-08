# DECISAO-AGENTE.md

**Projeto:** lista de tarefas (CLI `pda-projeto-ia` + MCP server `buscar_tarefas`). Cada tarefa tem `titulo`, `feita` e `prioridade` (`alta` ou `baixa`).

## Ramo escolhido: prompt simples

Uma chamada ao modelo, com a saída presa a uma lista fechada, dentro de um workflow n8n com gatilho de verdade (webhook).

**Justificativa:** a única decisão é "este título merece prioridade alta ou baixa?", uma por tarefa, com resultado de um valor só. Não há vários passos nem a escolha de qual ferramenta usar, então não precisa de agente. Também não dá para ser cron + if: "Entregar atividade até sexta" é alta e "Comprar pão" é baixa, e nenhuma regra fixa de palavras-chave separa isso sem errar muito.

## Por que não os outros dois

| Ramo | Por que não |
|---|---|
| cron + if | A prioridade depende do sentido do título, não de uma palavra ou valor fixo. |
| agente | O trabalho acaba na classificação. Nada a decidir sobre o que fazer depois, e o único "efeito" (destacar a tarefa) é um `if` no n8n. |

## Cuidados específicos deste projeto

- O título é texto escrito por terceiros (mesmo risco do `LOG-INJECTION-TEMPLATE.md`). O `system` diz para tratá-lo como dado, e o modelo só pode responder chamando a tool `sugerir_prioridade`, com `prioridade` limitada a `alta` ou `baixa`.
- O título é cortado em 200 caracteres antes de chegar ao modelo.
- A sugestão é só uma sugestão: o workflow responde com ela, mas não grava nada no `tarefas.json` (o MCP continua somente leitura).

## Custo

Ver `CUSTO-POR-EXECUCAO.csv` (linha `sua-automacao-01`). O workflow devolve `tokens_entrada`, `tokens_saida` e `custo_execucao_usd` em toda resposta.
