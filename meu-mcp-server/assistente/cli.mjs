// Uso:
//   npm run assistente -- conversar "o que ainda falta fazer?"
//   npm run assistente -- planejar  "por onde eu começo hoje?"
//   npm run assistente -- checar-chave
//
// Chama a API de verdade e custa dinheiro. A chave vem do .env (ver .env.example).

import { conversar, criarCliente, modelo, planejar } from "./cliente.mjs";

const [comando, ...resto] = process.argv.slice(2);
const texto = resto.join(" ").trim();

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.error("ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha (o .env não vai pro git).");
  process.exit(1);
}

if (comando === "checar-chave") {
  const resposta = await criarCliente().messages.create({
    model: modelo(),
    max_tokens: 16,
    messages: [{ role: "user", content: "Responda só: ok" }],
  });
  console.log(`Chave funcionando com o modelo ${modelo()} (stop_reason=${resposta.stop_reason}).`);
} else if (comando === "conversar" && texto) {
  const resultado = await conversar(texto, { onTexto: (pedaco) => process.stdout.write(pedaco) });
  process.stdout.write("\n");
  if (resultado.ok) {
    console.error(`(${resultado.voltas} volta(s); ferramentas: ${resultado.ferramentasUsadas.join(", ") || "nenhuma"})`);
  } else {
    console.error(`Não consegui responder: ${resultado.motivo}`);
    process.exitCode = 1; // exitCode, não exit(): no Windows, exit() com sockets abertos derruba o Node
  }
} else if (comando === "planejar" && texto) {
  const resultado = await planejar(texto);
  if (resultado.ok) {
    console.log(JSON.stringify(resultado.resultado, null, 2));
    console.error(`(plano válido na tentativa ${resultado.tentativas})`);
  } else {
    console.error(`Desisti depois de ${resultado.tentativas} tentativa(s): ${resultado.motivo}`);
    process.exitCode = 1;
  }
} else {
  console.error('Uso: npm run assistente -- <conversar|planejar> "texto"  |  npm run assistente -- checar-chave');
  process.exit(1);
}
