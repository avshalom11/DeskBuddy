import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadDirectory, type DirectoryEntry } from "../data/directory.ts";
import { loadPrivateContacts } from "../data/contacts.ts";
import type { PrivateContacts } from "../rules/contacts.ts";
import type { CoverageEntry } from "../rules/types.ts";

/**
 * Data the assistant needs. Real data from data/raw when it exists (never in git);
 * otherwise the made-up demo data and roles instead of names.
 */
export interface AppData {
  coverage: CoverageEntry[];
  directory: DirectoryEntry[];
  contacts: PrivateContacts;
  realDirectory: boolean;
  /** Generic name -> real name, from data/raw/real_names.json (the public repo never names the company). */
  realNames: Record<string, string>;
}

/** data/raw/real_names.json: { "חברת האם": "<real name>", "apps@company.example": "<real email>", ... } */
export function loadRealNames(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    return {};
  }
}

/** Puts the real names back into a tool result (longest names first, so one name never cuts another). */
export function withRealNames(text: string, names: Record<string, string> = {}): string {
  for (const k of Object.keys(names).sort((a, b) => b.length - a.length)) text = text.split(k).join(names[k]);
  return text;
}

export function loadAppData(root = new URL("../../", import.meta.url), opts: { demo?: boolean } = {}): AppData {
  const at = (p: string) => fileURLToPath(new URL(p, root)); // works on Windows too
  const coverage: CoverageEntry[] = JSON.parse(readFileSync(at("data/solo-coverage.json"), "utf-8"));
  // demo: never touch data/raw, even when it exists (for the public demo link)
  let directory = opts.demo ? [] : loadDirectory(at("data/raw/directory.json"));
  const realDirectory = directory.length > 0;
  if (!realDirectory) directory = loadDirectory(at("data/demo/directory.json"));
  const contacts = opts.demo ? {} : loadPrivateContacts(at("data/raw/procedure_contacts.json"), at("data/raw/supplier_contacts.json"));
  const realNames = opts.demo ? {} : loadRealNames(at("data/raw/real_names.json"));
  return { coverage, directory, contacts, realDirectory, realNames };
}
