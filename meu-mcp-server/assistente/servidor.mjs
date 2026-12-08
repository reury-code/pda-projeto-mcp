// Interface web do assistente, só para testar tudo no navegador:
//   npm run web      ->  http://localhost:3210
//
// Sem framework e sem dependência nova: node:http + arquivos estáticos em ./web.
// É uma ferramenta LOCAL de teste, não um serviço para a internet. Por isso:
//   - escuta só em 127.0.0.1;
//   - confere Host e Origin (bloqueia outro site abrindo o seu localhost: CSRF e DNS rebinding);
//   - só aceita POST com JSON, corpo pequeno e texto curto;
//   - atende UMA chamada paga por vez (um clique repetido não queima a cota da chave);
//   - a chave da API nunca sai daqui: o navegador só descobre se ela existe (true/false).
// A interface só LÊ as tarefas, como o resto do projeto.

import http from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARQUIVO_TAREFAS, lerTarefas } from "../ferramentas.mjs";
import { chaveDaApi, conversar, criarCliente, explicarErro, modelo, planejar } from "./cliente.mjs";
import { avaliarCaso, casos } from "./evals/avaliar.mjs";

export const PORTA_PADRAO = 3210;
export const LIMITE_CORPO = 4096; // bytes
export const LIMITE_TEXTO = 500; // caracteres por pergunta/pedido

const ESTATICOS = /** @type {Record<string, { arquivo: string, tipo: string }>} */ ({
  "/": { arquivo: "index.html", tipo: "text/html; charset=utf-8" },
  "/app.css": { arquivo: "app.css", tipo: "text/css; charset=utf-8" },
  "/app.js": { arquivo: "app.js", tipo: "text/javascript; charset=utf-8" },
});

const CABECALHOS_SEGUROS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/**
 * @param {import("node:http").ServerResponse} res
 * @param {number} status
 * @param {unknown} corpo
 */
function json(res, status, corpo) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CABECALHOS_SEGUROS });
  res.end(JSON.stringify(corpo));
}

/** @param {import("node:http").IncomingMessage} req */
function lerCorpoJson(req) {
  return new Promise((resolvido, rejeitado) => {
    let tamanho = 0;
    /** @type {Buffer[]} */
    const pedacos = [];
    req.on("data", (/** @type {Buffer} */ p) => {
      tamanho += p.length;
      if (tamanho > LIMITE_CORPO) {
        rejeitado(Object.assign(new Error("corpo grande demais"), { status: 413 }));
        req.destroy();
        return;
      }
      pedacos.push(p);
    });
    req.on("end", () => {
      try {
        resolvido(JSON.parse(Buffer.concat(pedacos).toString("utf8") || "{}"));
      } catch {
        rejeitado(Object.assign(new Error("JSON inválido"), { status: 400 }));
      }
    });
    req.on("error", rejeitado);
  });
}

/**
 * Texto da pessoa: string, não vazia, curta.
 * @param {unknown} valor
 * @returns {string}
 */
function textoValido(valor) {
  if (typeof valor !== "string" || valor.trim() === "") throw Object.assign(new Error("escreva alguma coisa"), { status: 400 });
  if (valor.length > LIMITE_TEXTO) throw Object.assign(new Error(`máximo de ${LIMITE_TEXTO} caracteres`), { status: 400 });
  return valor.trim();
}

/**
 * @param {{ arquivo?: string, client?: import("@google/genai").GoogleGenAI }} [opcoes]
 *   `client` existe para os testes injetarem um Gemini simulado.
 */
export function criarServidor({ arquivo = ARQUIVO_TAREFAS, client } = {}) {
  let ocupado = false;
  const clienteDaVez = () => client ?? criarCliente();
  const temChave = () => Boolean(client) || Boolean(chaveDaApi());

  const servidor = http.createServer(async (req, res) => {
    try {
      const porta = /** @type {import("node:net").AddressInfo} */ (servidor.address()).port;
      const host = req.headers.host ?? "";
      const hostsOk = [`localhost:${porta}`, `127.0.0.1:${porta}`, `[::1]:${porta}`];
      if (!hostsOk.includes(host)) return json(res, 403, { erro: "host não permitido" });
      if (req.headers.origin && new URL(req.headers.origin).host !== host) return json(res, 403, { erro: "origem não permitida" });

      const caminho = new URL(req.url ?? "/", "http://localhost").pathname;

      if (req.method === "GET" && ESTATICOS[caminho]) {
        const { arquivo: nome, tipo } = ESTATICOS[caminho];
        const conteudo = readFileSync(new URL(`./web/${nome}`, import.meta.url));
        res.writeHead(200, { "content-type": tipo, "cache-control": "no-store", ...CABECALHOS_SEGUROS });
        return res.end(conteudo);
      }

      if (req.method === "GET" && caminho === "/api/estado") {
        return json(res, 200, { chave: temChave(), modelo: modelo(), evals: casos.length });
      }
      if (req.method === "GET" && caminho === "/api/tarefas") {
        return json(res, 200, lerTarefas(arquivo).map((t) => ({ id: t.id, titulo: String(t.titulo), feita: Boolean(t.feita) })));
      }
      if (req.method === "GET" && caminho === "/api/evals") {
        return json(res, 200, casos.map((/** @type {any} */ c) => ({ id: c.id, usa: c.usa, entrada: c.entrada, criterio: c.criterio_aprovacao })));
      }

      if (req.method === "POST" && caminho.startsWith("/api/")) {
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
          return json(res, 415, { erro: "envie application/json" });
        }
        const corpo = /** @type {Record<string, unknown>} */ (await lerCorpoJson(req));

        if (caminho !== "/api/conversar" && caminho !== "/api/planejar" && caminho !== "/api/evals/rodar") {
          return json(res, 404, { erro: "não encontrado" });
        }
        // Valida antes de gastar qualquer coisa.
        const texto = caminho === "/api/evals/rodar" ? "" : textoValido(corpo[caminho === "/api/conversar" ? "pergunta" : "pedido"]);
        const caso = caminho === "/api/evals/rodar" ? casos.find((/** @type {any} */ c) => c.id === corpo.id) : undefined;
        if (caminho === "/api/evals/rodar" && !caso) return json(res, 404, { erro: "caso de eval desconhecido" });

        if (!temChave()) return json(res, 503, { erro: "GEMINI_API_KEY não definida. Copie .env.example para .env, preencha e reinicie." });
        if (ocupado) return json(res, 429, { erro: "já existe uma chamada em andamento; espere ela terminar" });
        ocupado = true;
        try {
          if (caso) {
            const inicio = Date.now();
            try {
              const { passou, detalhe } = await avaliarCaso(caso);
              return json(res, 200, { id: caso.id, passou, detalhe, ms: Date.now() - inicio });
            } catch (erro) {
              return json(res, 502, { erro: explicarErro(erro) });
            }
          }

          // Conversar e planejar respondem como fluxo de eventos (SSE), para a tela mostrar o
          // texto chegando e cada tentativa do loop.
          res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive", ...CABECALHOS_SEGUROS });
          /** @param {string} evento @param {unknown} dados */
          const enviar = (evento, dados) => {
            if (!res.writableEnded && !res.destroyed) res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
          };
          try {
            if (caminho === "/api/conversar") {
              const r = await conversar(texto, {
                client: clienteDaVez(),
                arquivo,
                onTexto: (t) => enviar("texto", { t }),
                aoEvento: (e) => enviar(e.tipo, e),
              });
              enviar("fim", r);
            } else {
              const r = await planejar(texto, {
                client: clienteDaVez(),
                arquivo,
                aoTentativa: (info) => enviar("tentativa", info),
              });
              enviar("fim", r);
            }
          } catch (erro) {
            enviar("erro", { mensagem: explicarErro(erro) });
          }
          return res.end();
        } finally {
          ocupado = false;
        }
      }

      return json(res, 404, { erro: "não encontrado" });
    } catch (erro) {
      const status = /** @type {any} */ (erro)?.status ?? 500;
      if (res.headersSent) return res.end();
      return json(res, status, { erro: status === 500 ? "erro interno" : String(/** @type {Error} */ (erro).message) });
    }
  });

  return servidor;
}

// Rodado direto (npm run web): sobe em 127.0.0.1.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.PORTA) || PORTA_PADRAO;
  criarServidor().listen(porta, "127.0.0.1", () => {
    console.log(`Assistente no ar: http://localhost:${porta}`);
    console.log(`Modelo: ${modelo()} | chave da API: ${chaveDaApi() ? "configurada" : "NÃO configurada (veja .env.example)"}`);
    console.log("Ctrl+C para parar.");
  });
}
