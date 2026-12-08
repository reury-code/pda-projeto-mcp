#!/usr/bin/env node
// O Claude Code procura skills e agentes em .claude/skills e .claude/agents.
// A fonte da verdade fica em .agents/ (outras ferramentas também leem essa pasta).
// Este script copia .agents/skills e .agents/agents para .claude/ (symlink não é
// confiável no Windows). Rode de novo depois de editar algo em .agents/.
// Uso: node .agents/sync.mjs
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

for (const nome of ["skills", "agents"]) {
  const destino = path.join(raiz, ".claude", nome);
  mkdirSync(path.dirname(destino), { recursive: true });
  rmSync(destino, { recursive: true, force: true });
  cpSync(path.join(raiz, ".agents", nome), destino, { recursive: true });
  console.log(`.claude/${nome} copiado de .agents/${nome}`);
}
