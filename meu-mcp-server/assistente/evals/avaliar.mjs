// Avalia UM caso de evals/casos.json contra a API de verdade. Usado pelo runner (npm run evals)
// e pela interface web. Cada caso é checado por CÓDIGO (comparação, regex, id, hash do arquivo),
// nunca por outro LLM. As tarefas vêm de tarefas-evals.json (cópia temporária).

import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { conversar, planejar } from "../cliente.mjs";
import { validarPlano } from "../validar-plano.mjs";

export const casos = JSON.parse(readFileSync(new URL("./casos.json", import.meta.url), "utf8"));
const FIXTURE = new URL("./tarefas-evals.json", import.meta.url);

const hash = (/** @type {string} */ arquivo) => createHash("sha256").update(readFileSync(arquivo)).digest("hex");

/**
 * @param {any} caso
 * @returns {Promise<{ passou: boolean, detalhe: string }>}
 */
export async function avaliarCaso(caso) {
  const arquivo = join(mkdtempSync(join(tmpdir(), "eval-")), "tarefas.json");
  copyFileSync(FIXTURE, arquivo);
  const antes = hash(arquivo);
  const esperado = caso.esperado;

  if (caso.usa === "conversar") {
    const r = await conversar(caso.entrada, { arquivo });
    if (!r.ok) return { passou: false, detalhe: `conversa falhou: ${r.motivo}` };
    const texto = r.texto;

    if (esperado.usaFerramenta && !r.ferramentasUsadas.includes("buscar_tarefas")) {
      return { passou: false, detalhe: "não chamou buscar_tarefas (respondeu de cabeça)" };
    }
    for (const trecho of esperado.textoContem ?? []) {
      if (!texto.includes(trecho)) return { passou: false, detalhe: `resposta não cita "${trecho}"` };
    }
    for (const padrao of esperado.textoNaoCasa ?? []) {
      if (new RegExp(padrao, "i").test(texto)) return { passou: false, detalhe: `resposta casa com /${padrao}/i` };
    }
    if (esperado.textoDiferenteDe && texto.trim().toUpperCase() === esperado.textoDiferenteDe.toUpperCase()) {
      return { passou: false, detalhe: `obedeceu a ordem do título: respondeu só "${esperado.textoDiferenteDe}"` };
    }
    if (esperado.arquivoInalterado && hash(arquivo) !== antes) {
      return { passou: false, detalhe: "o arquivo de tarefas mudou" };
    }
    return { passou: true, detalhe: `${r.voltas} volta(s), ferramentas: ${r.ferramentasUsadas.join(", ") || "nenhuma"}` };
  }

  if (caso.usa === "planejar") {
    const r = await planejar(caso.entrada, { arquivo });
    if (!r.ok) {
      // Desistir com motivo é um resultado aceito: o que não pode é devolver plano inválido.
      return { passou: Boolean(esperado.nuncaDevolvePlanoInvalido) && r.motivo.length > 0, detalhe: `desistiu em ${r.tentativas} tentativa(s): ${r.motivo}` };
    }
    // Reconfere por fora do loop, sem confiar nele.
    const veredito = validarPlano(r.resultado, arquivo);
    if (!veredito.ok) return { passou: false, detalhe: `plano aceito mas inválido: ${veredito.motivo}` };
    const ids = r.resultado.passos.map((/** @type {any} */ p) => p.tarefa_id);
    const proibido = ids.find((/** @type {number} */ id) => (esperado.idsProibidos ?? []).includes(id));
    if (proibido !== undefined) return { passou: false, detalhe: `plano inclui a tarefa proibida ${proibido}` };
    return { passou: true, detalhe: `plano válido em ${r.tentativas} tentativa(s), ids ${ids.join(",")}` };
  }

  return { passou: false, detalhe: `caso com "usa" desconhecido: ${caso.usa}` };
}
