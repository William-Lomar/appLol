#!/usr/bin/env node
// Users of the panel (there is no sign-up screen yet).
//
//   npm run usuario -- hash <senha>
//       prints the password hash, for an INSERT you write yourself
//   npm run usuario -- add <usuario> <senha> "<Nome#TAG>" [região]
//       inserts the user (região default BR)
//   npm run usuario -- senha <usuario> <nova-senha>
//   npm run usuario -- list
//
// Reads DATABASE_URL from .env.local (see package.json).
// Hash format (same as src/lib/password.ts): scrypt$N$r$p$<salt hex>$<hash hex>

import { randomBytes, scryptSync } from "node:crypto";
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

const [cmd, ...args] = process.argv.slice(2);

function usage() {
  console.error(`Uso:
  npm run usuario -- hash <senha>
  npm run usuario -- add <usuario> <senha> "<Nome#TAG>" [região]
  npm run usuario -- senha <usuario> <nova-senha>
  npm run usuario -- list`);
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
  default:
    usage();
}
