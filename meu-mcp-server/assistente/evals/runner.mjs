// Roda os casos de evals/casos.json em lote, contra a API de verdade (custa dinheiro).
//   npm run evals
// Sai com código 1 se algum caso falhar. As tarefas vêm de tarefas-evals.json (cópia temporária,
// para os casos não dependerem dos seus dados reais).
//
// Cada caso é checado por CÓDIGO (comparação, regex, id, hash do arquivo), nunca por outro LLM.

import { chaveDaApi } from "../cliente.mjs";
import { avaliarCaso, casos } from "./avaliar.mjs";

if (!chaveDaApi()) {
  console.error("GEMINI_API_KEY não definida. Copie .env.example para .env e preencha.");
  process.exit(1);
}
// Evals rodam várias vezes: dá para usar um modelo mais barato (MODELO_EVALS).
if (process.env.MODELO_EVALS) process.env.MODELO_PRINCIPAL = process.env.MODELO_EVALS;

console.log(`Rodando ${casos.length} caso(s)...\n`);
let falhas = 0;
const inicio = Date.now();

for (const caso of casos) {
  process.stdout.write(`  ${caso.id.padEnd(36)} `);
  try {
    const { passou, detalhe } = await avaliarCaso(caso);
    console.log(passou ? "PASSOU" : "FALHOU", "-", detalhe);
    if (!passou) falhas++;
  } catch (erro) {
    console.log("ERRO   -", erro instanceof Error ? erro.message : String(erro));
    falhas++;
  }
}

console.log(`\n${casos.length - falhas}/${casos.length} passaram em ${((Date.now() - inicio) / 1000).toFixed(1)}s.`);
// exitCode (e não process.exit) deixa as conexões fecharem sozinhas; no Windows, exit() com
// sockets abertos derruba o Node com "Assertion failed: UV_HANDLE_CLOSING".
if (falhas > 0) process.exitCode = 1;
