import { readFileSync, existsSync } from "node:fs";

/** One sheet of the operations Excel, as written by scripts/extract_directory.py. */
export interface DirectoryEntry {
  id: string; // Hebrew title, used as the source name
  about: string; // English, for the model
  kind: "table" | "lines" | "columns" | "wide";
  notes?: string[];
  records: Array<{ section?: string; fields?: Record<string, string>; text?: string }>;
}

export interface SearchInput {
  source?: string;
  section?: string; // keep only rows whose section contains this text
  query?: string;
  limit?: number;
}

const MAX_RESULT_CHARS = 24_000; // keep tool results small
const HEB_PREFIXES = ["ב", "ל", "מ", "ה", "ו", "ש", "כ"];

export function loadDirectory(path: string): DirectoryEntry[] {
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, "utf-8"));
}

function norm(s: string): string {
  return s
    .replace(/[ ‎‏]/g, " ")
    .replace(/["'׳״`’]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function recordText(r: DirectoryEntry["records"][number]): string {
  const parts = [r.section ?? "", r.text ?? "", ...Object.entries(r.fields ?? {}).map(([k, v]) => `${k}: ${v}`)];
  return parts.filter(Boolean).join(" | ");
}

/** A term matches the text directly, or without a leading Hebrew prefix letter (באר יעקב / בבאר יעקב). */
function termMatches(text: string, term: string): boolean {
  if (text.includes(term)) return true;
  if (term.length > 3 && HEB_PREFIXES.includes(term[0])) return text.includes(term.slice(1));
  return false;
}

/**
 * Keyword search over the directory. Records are ranked by how many query terms they contain.
 * With a source and an empty query, returns the whole source (up to the limit).
 */
export function searchDirectory(dir: DirectoryEntry[], input: SearchInput) {
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 80);
  const sources = input.source ? dir.filter((d) => d.id === input.source) : dir;
  if (input.source && sources.length === 0) {
    return { error: `Unknown source: ${input.source}`, sources: dir.map((d) => d.id) };
  }
  const terms = norm(input.query ?? "").split(/[\s,]+/).filter((t) => t.length > 1);

  const hits: Array<{ source: string; score: number; text: string }> = [];
  for (const d of sources) {
    for (const r of d.records) {
      if (input.section && !(r.section ?? "").includes(input.section)) continue;
      const text = recordText(r);
      const n = norm(text);
      const score = terms.length ? terms.filter((t) => termMatches(n, t)).length : 1;
      if (score > 0) hits.push({ source: d.id, score, text });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  const best = terms.length && hits.length ? hits[0].score : 0;
  // Prefer records that match every term; fall back to partial matches
  const ranked = terms.length ? hits.filter((h) => h.score === best) : hits;

  const records: Array<{ source: string; text: string }> = [];
  let size = 0;
  for (const h of ranked.slice(0, limit)) {
    if (size + h.text.length > MAX_RESULT_CHARS) break;
    records.push({ source: h.source, text: h.text });
    size += h.text.length;
  }
  const notes = sources.length === 1 ? sources[0].notes : undefined;
  return {
    total_matches: ranked.length,
    matched_terms: best,
    of_terms: terms.length,
    returned: records.length,
    ...(notes ? { notes } : {}),
    records,
  };
}

/** Short catalog of what is in the directory, for the system prompt. */
export function directoryCatalog(dir: DirectoryEntry[]): string {
  return dir.map((d) => `- "${d.id}" (${d.records.length} rows): ${d.about}`).join("\n");
}
