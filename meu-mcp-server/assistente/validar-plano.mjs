// A regra de negócio que o schema NÃO garante.
// Structured output garante FORMATO (campos, tipos). Não garante SENTIDO: um plano com
// "proxima_tarefa_id": 42 é JSON perfeito contra o schema e completamente errado se a
// tarefa 42 não existe, ou já foi concluída. Só o código conhece a lista real.

import { lerTarefas, ARQUIVO_TAREFAS } from "../ferramentas.mjs";

export const MAX_PASSOS = 5;
export const MAX_RESUMO = 280;
export const MAX_ACAO = 120;

/**
 * @param {any} plano saída bruta do modelo (já parseada)
 * @param {string} [arquivo] arquivo de tarefas a conferir (padrão: dados/tarefas.json)
 * @returns {{ ok: boolean, motivo?: string }}
 */
export function validarPlano(plano, arquivo = ARQUIVO_TAREFAS) {
  if (typeof plano?.resumo !== "string" || plano.resumo.trim() === "") {
    return { ok: false, motivo: "resumo ausente ou vazio" };
  }
  if (plano.resumo.length > MAX_RESUMO) {
    return { ok: false, motivo: `resumo com ${plano.resumo.length} caracteres (máximo ${MAX_RESUMO})` };
  }
  if (!Number.isInteger(plano.proxima_tarefa_id)) {
    return { ok: false, motivo: "proxima_tarefa_id ausente ou não inteiro" };
  }
  if (!Array.isArray(plano.passos) || plano.passos.length < 1 || plano.passos.length > MAX_PASSOS) {
    return { ok: false, motivo: `passos deve ter de 1 a ${MAX_PASSOS} itens` };
  }

  const pendentes = new Map(lerTarefas(arquivo).filter((t) => !t.feita).map((t) => [t.id, t]));
  const vistos = new Set();

  for (const passo of plano.passos) {
    if (!Number.isInteger(passo?.tarefa_id)) {
      return { ok: false, motivo: "passo sem tarefa_id inteiro" };
    }
    if (typeof passo.acao !== "string" || passo.acao.trim() === "" || passo.acao.length > MAX_ACAO) {
      return { ok: false, motivo: `passo da tarefa ${passo.tarefa_id}: acao vazia ou maior que ${MAX_ACAO} caracteres` };
    }
    if (!pendentes.has(passo.tarefa_id)) {
      return { ok: false, motivo: `tarefa ${passo.tarefa_id} não existe ou já foi concluída` };
    }
    if (vistos.has(passo.tarefa_id)) {
      return { ok: false, motivo: `tarefa ${passo.tarefa_id} aparece mais de uma vez nos passos` };
    }
    vistos.add(passo.tarefa_id);
  }

  if (!pendentes.has(plano.proxima_tarefa_id)) {
    return { ok: false, motivo: `proxima_tarefa_id ${plano.proxima_tarefa_id} não existe ou já foi concluída` };
  }
  if (plano.passos[0].tarefa_id !== plano.proxima_tarefa_id) {
    return {
      ok: false,
      motivo: `proxima_tarefa_id ${plano.proxima_tarefa_id} não bate com o primeiro passo (${plano.passos[0].tarefa_id})`,
    };
  }

  return { ok: true };
}
