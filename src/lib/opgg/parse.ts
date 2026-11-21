/**
 * The OP.GG MCP server answers field-filtered calls in a compact, Python-like
 * format instead of JSON:
 *
 *   class Data: summoner
 *   class Summoner: game_name,level
 *
 *   LolGetSummonerProfile(Data(Summoner("Kuroi Washi",164)))
 *
 * `parseOpgg` turns that into plain objects keyed by the declared field names.
 * Responses that are already JSON are parsed as JSON.
 */

type Value = string | number | boolean | null | Value[] | { [k: string]: Value };

export function parseOpgg<T = unknown>(text: string): T {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed) as T;
  }

  const classes = new Map<string, string[][]>();
  const lines = trimmed.split("\n");
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^class\s+([A-Za-z0-9_]+):\s*(.*)$/.exec(lines[i]);
    if (!m) break;
    const fields = m[2].split(",").map((f) => f.trim()).filter(Boolean);
    const list = classes.get(m[1]) ?? [];
    list.push(fields);
    classes.set(m[1], list);
  }
  const expr = lines.slice(i).join("\n").trim();
  const parser = new ExprParser(expr, classes);
  const value = parser.parseValue();
  return value as T;
}

class ExprParser {
  private pos = 0;
  private readonly src: string;
  private readonly classes: Map<string, string[][]>;

  constructor(src: string, classes: Map<string, string[][]>) {
    this.src = src;
    this.classes = classes;
  }

  parseValue(): Value {
    this.skipWs();
    const ch = this.src[this.pos];
    if (ch === '"' || ch === "'") return this.parseString();
    if (ch === "[") return this.parseList();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return this.parseNumber();
    const ident = this.parseIdent();
    switch (ident) {
      case "null":
      case "None":
        return null;
      case "true":
      case "True":
        return true;
      case "false":
      case "False":
        return false;
    }
    this.skipWs();
    if (this.src[this.pos] !== "(") {
      throw new Error(`OP.GG parse: unexpected token "${ident}" at ${this.pos}`);
    }
    this.pos++;
    const args = this.parseItems(")");
    return this.build(ident, args);
  }

  private build(name: string, args: Value[]): Value {
    const candidates = this.classes.get(name);
    const fields =
      candidates?.find((f) => f.length === args.length) ?? candidates?.[0];
    // Root wrapper classes (e.g. LolGetSummonerProfile) are declared as well,
    // but if one is missing and it has a single argument, unwrap it.
    if (!fields) {
      return args.length === 1 ? args[0] : args;
    }
    const obj: { [k: string]: Value } = {};
    fields.forEach((f, idx) => {
      obj[f] = idx < args.length ? args[idx] : null;
    });
    return obj;
  }

  private parseItems(close: string): Value[] {
    const items: Value[] = [];
    this.skipWs();
    if (this.src[this.pos] === close) {
      this.pos++;
      return items;
    }
    for (;;) {
      items.push(this.parseValue());
      this.skipWs();
      const c = this.src[this.pos++];
      if (c === close) return items;
      if (c !== ",") {
        throw new Error(`OP.GG parse: expected "," or "${close}" at ${this.pos - 1}`);
      }
    }
  }

  private parseList(): Value[] {
    this.pos++; // [
    return this.parseItems("]");
  }

  private parseString(): string {
    const quote = this.src[this.pos++];
    let out = "";
    while (this.pos < this.src.length) {
      const c = this.src[this.pos++];
      if (c === quote) return out;
      if (c !== "\\") {
        out += c;
        continue;
      }
      const e = this.src[this.pos++];
      switch (e) {
        case "n":
          out += "\n";
          break;
        case "t":
          out += "\t";
          break;
        case "r":
          out += "\r";
          break;
        case "b":
          out += "\b";
          break;
        case "f":
          out += "\f";
          break;
        case "u": {
          out += String.fromCharCode(parseInt(this.src.slice(this.pos, this.pos + 4), 16));
          this.pos += 4;
          break;
        }
        default:
          out += e; // \" \' \\ \/
      }
    }
    throw new Error("OP.GG parse: unterminated string");
  }

  private parseNumber(): number {
    const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(this.src.slice(this.pos));
    if (!m) throw new Error(`OP.GG parse: bad number at ${this.pos}`);
    this.pos += m[0].length;
    return Number(m[0]);
  }

  private parseIdent(): string {
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.src.slice(this.pos));
    if (!m) throw new Error(`OP.GG parse: unexpected "${this.src[this.pos]}" at ${this.pos}`);
    this.pos += m[0].length;
    return m[0];
  }

  private skipWs() {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
  }
}
