// Testes do servidor da interface web. Sem API: o Gemini é simulado e o servidor sobe numa porta livre.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FinishReason } from "@google/genai";
import { criarServidor, LIMITE_TEXTO } from "../assistente/servidor.mjs";

const TAREFAS = [
  { id: 1, titulo: "Estudar prompts", feita: true },
  { id: 2, titulo: "Entregar atividade", feita: false },
  { id: 3, titulo: "Revisar README", feita: false },
];

function arquivoDeTarefas() {
  const f = join(mkdtempSync(join(tmpdir(), "srv-")), "tarefas.json");
  writeFileSync(f, JSON.stringify(TAREFAS));
  return f;
}

/** @param {any[]} partes @param {string} [finishReason] */
const pedaco = (partes, finishReason) => ({
  candidates: [{ content: { role: "model", parts: partes }, ...(finishReason ? { finishReason } : {}) }],
});

/**
 * Gemini simulado: 1ª volta pede a ferramenta, 2ª responde. `porta` (opcional) segura a 1ª chamada.
 * @param {{ porta?: Promise<void>, aoChamar?: () => void, erro?: Error, plano?: object }} [opcoes]
 */
function geminiFalso({ porta, aoChamar, erro, plano } = {}) {
  let volta = 0;
  return /** @type {any} */ ({
    models: {
      async generateContentStream() {
        aoChamar?.();
        if (porta) await porta;
        if (erro) throw erro;
        const turno = volta++ === 0
          ? [pedaco([{ text: "Vou olhar. " }]), pedaco([{ functionCall: { id: "fc1", name: "buscar_tarefas", args: { apenas_pendentes: true } } }], FinishReason.STOP)]
          : [pedaco([{ text: "Falta entregar " }]), pedaco([{ text: "a atividade." }], FinishReason.STOP)];
        return (async function* () { for (const p of turno) yield p; })();
      },
      async generateContent() {
        aoChamar?.();
        if (porta) await porta;
        if (erro) throw erro;
        return pedaco([{ text: JSON.stringify(plano ?? { resumo: "Comece pela entrega.", proxima_tarefa_id: 2, passos: [{ tarefa_id: 2, acao: "Entregar" }] }) }], FinishReason.STOP);
      },
    },
  });
}

/**
 * Sobe o servidor, roda `fn(chamar)` e derruba tudo no fim.
 * @param {{ client?: any }} opcoes
 * @param {(chamar: (metodo: string, caminho: string, extra?: { headers?: Record<string, string>, corpo?: string }) => Promise<{ status: number, headers: http.IncomingHttpHeaders, texto: string }>, porta: number) => Promise<void>} fn
 */
async function comServidor({ client }, fn) {
  const servidor = criarServidor({ arquivo: arquivoDeTarefas(), client });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", () => ok(undefined)));
  const porta = /** @type {import("node:net").AddressInfo} */ (servidor.address()).port;
  /** @type {Parameters<typeof fn>[0]} */
  const chamar = (metodo, caminho, { headers = {}, corpo } = {}) =>
    new Promise((resolvido, rejeitado) => {
      const req = http.request({ host: "127.0.0.1", port: porta, path: caminho, method: metodo, agent: false, headers: { host: `127.0.0.1:${porta}`, ...headers } }, (res) => {
        let texto = "";
        res.setEncoding("utf8");
        res.on("data", (d) => (texto += d));
        res.on("end", () => resolvido({ status: res.statusCode ?? 0, headers: res.headers, texto }));
      });
      req.on("error", rejeitado);
      req.end(corpo);
    });
  try {
    await fn(chamar, porta);
  } finally {
    servidor.closeAllConnections();
    await new Promise((ok) => servidor.close(() => ok(undefined)));
  }
}

const JSON_H = { "content-type": "application/json" };

/** @param {string} texto */
function eventos(texto) {
  return texto
    .split("\n\n")
    .filter(Boolean)
    .map((bloco) => {
      const nome = /^event: (.*)$/m.exec(bloco)?.[1] ?? "";
      const dados = JSON.parse(/^data: (.*)$/m.exec(bloco)?.[1] ?? "null");
      return { nome, dados };
    });
}

test("serve a página com CSP e sem cache", async () => {
  await comServidor({ client: geminiFalso() }, async (chamar) => {
    const r = await chamar("GET", "/");
    assert.equal(r.status, 200);
    assert.match(r.headers["content-type"] ?? "", /text\/html/);
    assert.match(String(r.headers["content-security-policy"]), /default-src 'none'/);
    assert.match(r.texto, /Bancada/);
    assert.equal((await chamar("GET", "/app.js")).status, 200);
    assert.equal((await chamar("GET", "/app.css")).status, 200);
    assert.equal((await chamar("GET", "/../package.json")).status, 404);
    assert.equal((await chamar("GET", "/web/index.html")).status, 404);
  });
});

test("recusa Host de outro domínio (DNS rebinding) e Origin de outro site (CSRF)", async () => {
  await comServidor({ client: geminiFalso() }, async (chamar) => {
    assert.equal((await chamar("GET", "/api/tarefas", { headers: { host: "evil.example.com" } })).status, 403);
    assert.equal((await chamar("POST", "/api/conversar", { headers: { ...JSON_H, origin: "http://evil.example.com" }, corpo: JSON.stringify({ pergunta: "oi" }) })).status, 403);
  });
});

test("/api/estado diz se há chave, mas nunca mostra a chave", async () => {
  const anterior = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "chave-secreta-so-de-teste-123";
  try {
    await comServidor({ client: undefined }, async (chamar) => {
      const r = await chamar("GET", "/api/estado");
      assert.equal(JSON.parse(r.texto).chave, true);
      assert.ok(!r.texto.includes("chave-secreta-so-de-teste-123"));
    });
  } finally {
    if (anterior === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = anterior;
  }
});

test("/api/tarefas e /api/evals listam, só leitura", async () => {
  await comServidor({ client: geminiFalso() }, async (chamar) => {
    const tarefas = JSON.parse((await chamar("GET", "/api/tarefas")).texto);
    assert.deepEqual(tarefas.map((/** @type {any} */ t) => t.id), [1, 2, 3]);
    const evals = JSON.parse((await chamar("GET", "/api/evals")).texto);
    assert.ok(evals.length >= 5);
    assert.ok(evals.every((/** @type {any} */ c) => c.id && c.entrada));
    assert.equal((await chamar("DELETE", "/api/tarefas")).status, 404);
    assert.equal((await chamar("POST", "/api/tarefas", { headers: JSON_H, corpo: "{}" })).status, 404);
  });
});

test("entrada ruim é recusada antes de gastar a API", async () => {
  let chamadas = 0;
  await comServidor({ client: geminiFalso({ aoChamar: () => chamadas++ }) }, async (chamar) => {
    assert.equal((await chamar("POST", "/api/conversar", { corpo: JSON.stringify({ pergunta: "oi" }) })).status, 415);
    assert.equal((await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: "{quebrado" })).status, 400);
    assert.equal((await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "   " }) })).status, 400);
    assert.equal((await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: 42 }) })).status, 400);
    assert.equal((await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "x".repeat(LIMITE_TEXTO + 1) }) })).status, 400);
    assert.equal((await chamar("POST", "/api/planejar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "serve o campo errado" }) })).status, 400);
    assert.equal((await chamar("POST", "/api/evals/rodar", { headers: JSON_H, corpo: JSON.stringify({ id: "nao-existe" }) })).status, 404);
    const grande = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "x".repeat(10_000) }) }).catch(() => ({ status: 413 }));
    assert.equal(grande.status, 413);
  });
  assert.equal(chamadas, 0, "nenhuma dessas chamadas pode ter chegado no modelo");
});

test("sem chave de API: 503 com instrução, sem chamar nada", async () => {
  const guardado = { g: process.env.GEMINI_API_KEY, k: process.env.GOOGLE_API_KEY };
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  try {
    await comServidor({ client: undefined }, async (chamar) => {
      assert.equal(JSON.parse((await chamar("GET", "/api/estado")).texto).chave, false);
      const r = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "oi" }) });
      assert.equal(r.status, 503);
      assert.match(JSON.parse(r.texto).erro, /GEMINI_API_KEY/);
    });
  } finally {
    if (guardado.g !== undefined) process.env.GEMINI_API_KEY = guardado.g;
    if (guardado.k !== undefined) process.env.GOOGLE_API_KEY = guardado.k;
  }
});

test("/api/conversar: devolve o rastro em SSE (volta, ferramenta, texto em pedaços, fim)", async () => {
  await comServidor({ client: geminiFalso() }, async (chamar) => {
    const r = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "o que falta?" }) });
    assert.equal(r.status, 200);
    assert.match(r.headers["content-type"] ?? "", /text\/event-stream/);
    const evs = eventos(r.texto);
    assert.deepEqual(evs.map((e) => e.nome), ["volta", "texto", "ferramenta", "volta", "texto", "texto", "fim"]);
    const ferramenta = evs.find((e) => e.nome === "ferramenta")?.dados;
    assert.equal(ferramenta.nome, "buscar_tarefas");
    assert.equal(ferramenta.ok, true);
    assert.equal(ferramenta.resumo, "2 tarefa(s) devolvida(s)");
    const fim = evs.at(-1)?.dados;
    assert.equal(fim.ok, true);
    assert.equal(fim.texto, "Falta entregar a atividade.");
  });
});

test("/api/planejar: mostra cada tentativa e o veredito do validador", async () => {
  const inventado = { resumo: "x", proxima_tarefa_id: 99, passos: [{ tarefa_id: 99, acao: "algo" }] };
  await comServidor({ client: geminiFalso({ plano: inventado }) }, async (chamar) => {
    const r = await chamar("POST", "/api/planejar", { headers: JSON_H, corpo: JSON.stringify({ pedido: "por onde começo?" }) });
    const evs = eventos(r.texto);
    const tentativas = evs.filter((e) => e.nome === "tentativa");
    assert.equal(tentativas.length, 3, "o loop tenta 3 vezes");
    assert.ok(tentativas.every((t) => t.dados.ok === false && /99/.test(t.dados.motivo)));
    const fim = evs.at(-1)?.dados;
    assert.equal(fim.ok, false);
    assert.equal(fim.tentativas, 3);
  });

  await comServidor({ client: geminiFalso() }, async (chamar) => {
    const r = await chamar("POST", "/api/planejar", { headers: JSON_H, corpo: JSON.stringify({ pedido: "por onde começo?" }) });
    const evs = eventos(r.texto);
    assert.deepEqual(evs.map((e) => e.nome), ["tentativa", "fim"]);
    assert.equal(evs[1].dados.resultado.proxima_tarefa_id, 2);
  });
});

test("erro da API vira evento 'erro' legível, não derruba o servidor", async () => {
  const erro = Object.assign(new Error(JSON.stringify({ error: { message: "alta demanda" } })), { status: 503 });
  await comServidor({ client: geminiFalso({ erro }) }, async (chamar) => {
    const r = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "oi" }) });
    const evs = eventos(r.texto);
    const e = evs.find((x) => x.nome === "erro");
    assert.match(e?.dados.mensagem, /503/);
    assert.match(e?.dados.mensagem, /alta demanda/);
    assert.equal((await chamar("GET", "/api/estado")).status, 200, "servidor segue de pé");
  });
});

test("uma chamada paga por vez: a segunda leva 429 e a primeira termina normalmente", { timeout: 10_000 }, async () => {
  /** @type {() => void} */
  let soltar = () => {};
  const porta = new Promise((ok) => { soltar = () => ok(undefined); });
  /** @type {() => void} */
  let primeiraChegou = () => {};
  const chegou = new Promise((ok) => { primeiraChegou = () => ok(undefined); });
  await comServidor({ client: geminiFalso({ porta: /** @type {Promise<void>} */ (porta), aoChamar: () => primeiraChegou() }) }, async (chamar) => {
    const primeira = chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "oi" }) });
    await chegou;
    const segunda = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "oi de novo" }) });
    assert.equal(segunda.status, 429);
    soltar();
    const r = await primeira;
    assert.equal(r.status, 200);
    assert.equal(eventos(r.texto).at(-1)?.dados.ok, true);
    // liberou: agora aceita outra
    const terceira = await chamar("POST", "/api/conversar", { headers: JSON_H, corpo: JSON.stringify({ pergunta: "mais uma" }) });
    assert.equal(terceira.status, 200);
  });
});
