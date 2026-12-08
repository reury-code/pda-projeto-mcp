// O LOOP DETERMINÍSTICO. O modelo (não-determinístico) entra só como o argumento
// `chamarModelo`; quem decide se a saída serve é `validar`, em código.
//
// Padrão: chamarModelo() especifica -> validar() lê o que voltou -> o loop rejeita e
// tenta de novo, ou desiste devolvendo { ok: false, motivo, tentativas } (nunca lança).

export const MAX_TENTATIVAS_PADRAO = 3;

/**
 * @typedef {{ tentativa: number, ultimoMotivo: string | null }} ContextoTentativa
 * @typedef {{ ok: boolean, motivo?: string }} Veredito
 * @typedef {{ ok: true, resultado: any, tentativas: number } | { ok: false, motivo: string, tentativas: number }} ResultadoLoop
 */

/**
 * @param {Object} opcoes
 * @param {(contexto: ContextoTentativa) => Promise<any>} opcoes.chamarModelo - UMA chamada ao modelo.
 *   Recebe o motivo da recusa anterior, para poder pedir a correção.
 * @param {(saida: any) => Veredito} opcoes.validar - a regra de negócio, em código.
 * @param {number} [opcoes.maxTentativas]
 * @returns {Promise<ResultadoLoop>}
 */
export async function rodarLoop({ chamarModelo, validar, maxTentativas = MAX_TENTATIVAS_PADRAO }) {
  /** @type {string | null} */
  let ultimoMotivo = null;

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    let saida;
    try {
      saida = await chamarModelo({ tentativa, ultimoMotivo });
    } catch (erro) {
      // Falhar de vez em quando faz parte do não-determinismo (rede, limite de taxa, JSON quebrado).
      ultimoMotivo = `chamada ao modelo falhou: ${erro instanceof Error ? erro.message : String(erro)}`;
      continue;
    }

    const veredito = validar(saida);
    if (veredito.ok) return { ok: true, resultado: saida, tentativas: tentativa };
    ultimoMotivo = veredito.motivo ?? "validação recusou a saída sem dizer por quê";
  }

  return desistir(ultimoMotivo ?? "nenhuma tentativa foi feita", maxTentativas);
}

/**
 * Formato previsível para quem chama (CLI, eval): sempre { ok: false, motivo, tentativas }.
 * @param {string} motivo
 * @param {number} tentativas
 * @returns {ResultadoLoop}
 */
function desistir(motivo, tentativas) {
  return { ok: false, motivo, tentativas };
}
