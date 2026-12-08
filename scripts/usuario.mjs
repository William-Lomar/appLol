#!/usr/bin/env node
// Users of the panel (there is no sign-up screen yet).
//
//   npm run usuario -- hash <senha>
//       prints the password hash, for an INSERT you write yourself
//   npm run usuario -- add <usuario> <senha> "<Nome#TAG>" [região]
//       inserts the user (região default BR)
//   npm run usuario -- senha <usuario> <nova-senha>
//   npm run usuario -- list
//   npm run usuario -- token <usuario> [nome]
//       creates an API token for the MCP endpoint (shown once; only its SHA-256 is stored)
//   npm run usuario -- tokens <usuario>
//   npm run usuario -- revogar <id>
//
// Reads DATABASE_URL from .env.local (see package.json).
// Hash format (same as src/lib/password.ts): scrypt$N$r$p$<salt hex>$<hash hex>

import { createHash, randomBytes, scryptSync } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const N = 16384, R = 8, P = 1, KEYLEN = 64;

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está configurada.");
  return neon(process.env.DATABASE_URL);
}

async function ensureUsers(sql) {
  await sql.query(`CREATE TABLE IF NOT EXISTS users (
    username        text PRIMARY KEY,
    password_hash   text NOT NULL,
    riot_game_name  text NOT NULL,
    riot_tag_line   text NOT NULL,
    riot_region     text NOT NULL DEFAULT 'BR',
    created_at      timestamptz NOT NULL DEFAULT now()
  )`);
}

async function ensureTokens(sql) {
  await ensureUsers(sql);
  await sql.query(`CREATE TABLE IF NOT EXISTS api_tokens (
    id            serial PRIMARY KEY,
    username      text NOT NULL REFERENCES users (username) ON DELETE CASCADE,
    name          text NOT NULL,
    token_hash    text NOT NULL UNIQUE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_used_at  timestamptz,
    revoked_at    timestamptz
  )`);
}

const [cmd, ...args] = process.argv.slice(2);

function usage() {
  console.error(`Uso:
  npm run usuario -- hash <senha>
  npm run usuario -- add <usuario> <senha> "<Nome#TAG>" [região]
  npm run usuario -- senha <usuario> <nova-senha>
  npm run usuario -- list
  npm run usuario -- token <usuario> [nome]
  npm run usuario -- tokens <usuario>
  npm run usuario -- revogar <id>`);
  process.exit(1);
}

switch (cmd) {
  case "hash": {
    if (!args[0]) usage();
    console.log(hashPassword(args[0]));
    break;
  }
  case "add": {
    const [username, password, riotId, region = "BR"] = args;
    const [gameName, tagLine] = (riotId ?? "").split("#");
    if (!username || !password || !gameName || !tagLine) usage();
    const sql = db();
    await ensureUsers(sql);
    const rows = await sql`
      INSERT INTO users (username, password_hash, riot_game_name, riot_tag_line, riot_region)
      VALUES (${username}, ${hashPassword(password)}, ${gameName.trim()}, ${tagLine.trim()}, ${region.toUpperCase()})
      ON CONFLICT (username) DO NOTHING
      RETURNING username`;
    if (!rows[0]) {
      console.error(`O usuário "${username}" já existe (use "senha" para trocar a senha).`);
      process.exit(1);
    }
    console.log(`Usuário "${username}" criado → ${gameName}#${tagLine} (${region.toUpperCase()}).`);
    break;
  }
  case "senha": {
    const [username, password] = args;
    if (!username || !password) usage();
    const sql = db();
    const rows = await sql`UPDATE users SET password_hash = ${hashPassword(password)} WHERE username = ${username} RETURNING username`;
    console.log(rows[0] ? `Senha de "${username}" alterada.` : `Usuário "${username}" não encontrado.`);
    break;
  }
  case "list": {
    const sql = db();
    await ensureUsers(sql);
    const rows = await sql`SELECT username, riot_game_name, riot_tag_line, riot_region, created_at FROM users ORDER BY created_at`;
    if (!rows.length) console.log("Nenhum usuário.");
    for (const r of rows) console.log(`${r.username.padEnd(16)} ${r.riot_game_name}#${r.riot_tag_line} (${r.riot_region})`);
    break;
  }
  case "token": {
    const [username, name = "Claude Code"] = args;
    if (!username) usage();
    const sql = db();
    await ensureTokens(sql);
    const token = `lolp_${randomBytes(32).toString("base64url")}`;
    const hash = createHash("sha256").update(token).digest("hex");
    const rows = await sql`
      INSERT INTO api_tokens (username, name, token_hash)
      SELECT username, ${name}, ${hash} FROM users WHERE username = ${username}
      RETURNING id`;
    if (!rows[0]) {
      console.error(`Usuário "${username}" não encontrado.`);
      process.exit(1);
    }
    console.log(`Token #${rows[0].id} de "${username}" (${name}). Guarde agora, ele não é mostrado de novo:\n\n${token}\n`);
    break;
  }
  case "tokens": {
    const [username] = args;
    if (!username) usage();
    const sql = db();
    await ensureTokens(sql);
    const rows = await sql`
      SELECT id, name, created_at, last_used_at, revoked_at FROM api_tokens
      WHERE username = ${username} ORDER BY id`;
    if (!rows.length) console.log("Nenhum token.");
    const d = (t) => (t ? new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "nunca");
    for (const r of rows) {
      console.log(`#${r.id}  ${r.name}  criado ${d(r.created_at)}  último uso ${d(r.last_used_at)}${r.revoked_at ? "  (revogado)" : ""}`);
    }
    break;
  }
  case "revogar": {
    const id = Number(args[0]);
    if (!Number.isInteger(id)) usage();
    const sql = db();
    const rows = await sql`UPDATE api_tokens SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL RETURNING username`;
    console.log(rows[0] ? `Token #${id} de "${rows[0].username}" revogado.` : `Token #${id} não encontrado ou já revogado.`);
    break;
  }
  default:
    usage();
}
