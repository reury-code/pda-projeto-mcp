# Automação n8n: sugerir prioridade de tarefa

Webhook (`POST /webhook/tarefa-pda`) recebe `{"titulo": "..."}`, o Claude Haiku 4.5 sugere `alta` ou `baixa` chamando a tool `sugerir_prioridade`, o workflow calcula o custo da execução e responde. A decisão de arquitetura está em [../DECISAO-AGENTE.md](../DECISAO-AGENTE.md).

## Rodar

1. Docker Desktop aberto, então:
   ```bash
   docker volume create n8n_data
   docker run -d --name n8n -p 5678:5678 \
     -e GENERIC_TIMEZONE="America/Sao_Paulo" -e TZ="America/Sao_Paulo" \
     -v n8n_data:/home/node/.n8n n8nio/n8n
   ```
2. Abra http://localhost:5678 e crie o usuário local.
3. **Workflows → Import from File** → `workflow-prioridade-tarefa.json`.
4. **Credentials → New → Header Auth**: nome do header `x-api-key`, valor = sua `ANTHROPIC_API_KEY`. A chave fica só dentro do n8n, nunca no repo.
5. No node **3. Sugerir prioridade com Claude**, escolha essa credencial.
6. Ative o workflow (toggle **Active**) e dispare a URL de **produção**:
   ```bash
   curl -X POST http://localhost:5678/webhook/tarefa-pda \
     -H "Content-Type: application/json" \
     -d '{"titulo":"Entregar atividade da semana 12 até sexta"}'
   ```
7. A resposta traz `prioridade`, `motivo`, `tokens_entrada`, `tokens_saida` e `custo_execucao_usd`. Copie os tokens para a linha `sua-automacao-01` do [../CUSTO-POR-EXECUCAO.csv](../CUSTO-POR-EXECUCAO.csv).
8. Observabilidade: a execução fica na aba **Executions** do n8n. Tire um print dela (é a prova de "observação real").

Se der 404: você usou a URL de teste (`/webhook-test/`) ou o workflow não está ativo.
