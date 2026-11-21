#!/usr/bin/env node
// Manage match analyses stored in the `matches` table.
//
//   npm run analise -- list [n]           recent stored matches (default 15)
//   npm run analise -- get <id>           print a match's analysis
//   npm run analise -- set <id> <file.md> save the Markdown file as the analysis
//   npm run analise -- clear <id>         remove a match's analysis
//
// Reads DATABASE_URL and APP_USERNAME from .env.local (see package.json).

import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL);
const user = process.env.APP_USERNAME;
const [cmd, ...args] = process.argv.slice(2);

function brt(ts) {
  return new Date(ts).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function requireMatch(id) {
  const rows = await sql`SELECT id, champion_name, result FROM matches WHERE username = ${user} AND id = ${id}`;
  if (!rows[0]) {
    console.error(`Partida não encontrada no banco: ${id}`);
    process.exit(1);
  }
  return rows[0];
}

switch (cmd) {
  case "list": {
    const n = Number(args[0] ?? 15);
    const rows = await sql`
      SELECT id, played_at, game_type, champion_name, position, result, kills, deaths, assists,
             (analise IS NOT NULL AND btrim(analise) <> '') AS has_analise
      FROM matches WHERE username = ${user}
      ORDER BY played_at DESC LIMIT ${n}`;
    for (const r of rows) {
      console.log(
        [
          brt(r.played_at),
          r.result === "WIN" ? "V" : "D",
          `${r.champion_name} (${r.position ?? "?"})`,
          `${r.kills}/${r.deaths}/${r.assists}`,
          r.game_type,
          r.has_analise ? "✓ análise" : "-",
          r.id,
        ].join("  "),
      );
    }
    break;
  }
  case "get": {
    await requireMatch(args[0]);
    const [r] = await sql`SELECT analise, analise_updated_at FROM matches WHERE username = ${user} AND id = ${args[0]}`;
    console.log(r.analise ?? "(sem análise)");
    break;
  }
  case "set": {
    const [id, file] = args;
    if (!id || !file) {
      console.error("Uso: set <id> <arquivo.md>");
      process.exit(1);
    }
    const m = await requireMatch(id);
    const text = readFileSync(file, "utf8").trim();
    await sql`UPDATE matches SET analise = ${text}, analise_updated_at = now() WHERE username = ${user} AND id = ${id}`;
    console.log(`Análise salva: ${m.champion_name} (${m.result}) — ${text.length} caracteres`);
    break;
  }
  case "clear": {
    const m = await requireMatch(args[0]);
    await sql`UPDATE matches SET analise = NULL, analise_updated_at = NULL WHERE username = ${user} AND id = ${args[0]}`;
    console.log(`Análise removida: ${m.champion_name}`);
    break;
  }
  default:
    console.log("Comandos: list [n] | get <id> | set <id> <arquivo.md> | clear <id>");
}
