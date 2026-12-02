import "server-only";

/**
 * Reads docs/handleiding.md once per server instance and parses it.
 *
 * The file is bundled into the functions that read it through
 * outputFileTracingIncludes in next.config.mjs (/api/admin/help and the
 * tenant help page).
 */
import fs   from "node:fs";
import path from "node:path";
import { parseManual, type ParsedManual } from "./manual";

const MANUAL_FILE = path.join(process.cwd(), "docs", "handleiding.md");

let cached: { raw: string; parsed: ParsedManual } | null = null;

export function readManual(): { raw: string; parsed: ParsedManual } | null {
  if (cached && process.env.NODE_ENV === "production") return cached;
  try {
    const raw = fs.readFileSync(MANUAL_FILE, "utf8");
    cached = { raw, parsed: parseManual(raw) };
    return cached;
  } catch {
    return null;
  }
}
