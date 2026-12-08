// Uso:
//   npm run assistente -- conversar "o que ainda falta fazer?"
//   npm run assistente -- planejar  "por onde eu começo hoje?"
//   npm run assistente -- checar-chave
//
// Chama a API de verdade (o plano gratuito tem limite). A chave vem do .env (ver .env.example).

import { chaveDaApi, conversar, criarCliente, explicarErro, modelo, planejar } from "./cliente.mjs";

const [comando, ...resto] = process.argv.slice(2);
const texto = resto.join(" ").trim();

if (!chaveDaApi()) {
  console.error("GEMINI_API_KEY não definida. Copie .env.example para .env e preencha (o .env não vai pro git).");
  process.exit(1);
}

// exitCode (e não process.exit) deixa as conexões fecharem sozinhas; no Windows, exit() com
// sockets abertos derruba o Node com "Assertion failed: UV_HANDLE_CLOSING".
try {
  if (comando === "checar-chave") {
    const resposta = await criarCliente().models.generateContent({
      model: modelo(),
      contents: "Responda só: ok",
    });
    console.log(`Chave funcionando com o modelo ${modelo()} (finishReason=${resposta.candidates?.[0]?.finishReason}).`);
  } else if (comando === "conversar" && texto) {
    const resultado = await conversar(texto, { onTexto: (pedaco) => process.stdout.write(pedaco) });
    process.stdout.write("\n");
    if (resultado.ok) {
      console.error(`(${resultado.voltas} volta(s); ferramentas: ${resultado.ferramentasUsadas.join(", ") || "nenhuma"})`);
    } else {
      console.error(`Não consegui responder: ${resultado.motivo}`);
      process.exitCode = 1;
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
    process.exitCode = 1;
  }
} catch (erro) {
  console.error(`\n${explicarErro(erro)}`);
  process.exitCode = 1;
}
