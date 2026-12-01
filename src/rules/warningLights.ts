import catalog from "../../data/warning_lights.json" with { type: "json" };

/**
 * Dashboard warning lights: what a light means and what the owner's manual tells the driver.
 * Summarised from public manuals and guides. Urgency and routing still come only from the fault procedure.
 */
type Light = (typeof catalog.general)[number];

const norm = (t: string) => t.toLowerCase().replace(/["'׳״`]/g, "").replace(/\s+/g, " ").trim();
const PREFIX = /^(ה|ו|ש|ב|ל|מ|כ)+/;

function hits(text: string, words: string[]): number {
  const t = norm(text);
  const tokens = t.split(/[\s,.;:!?()/-]+/).filter(Boolean);
  let score = 0;
  for (const w of words.map(norm)) {
    if (!w) continue;
    if (t.includes(w)) score += w.length >= 3 ? 2 : 1;
    else if (w.length >= 3 && tokens.some((k) => k.replace(PREFIX, "") === w || k.replace(PREFIX, "").startsWith(w))) score += 1;
  }
  return score;
}

export function findBrand(text: string) {
  let best: (typeof catalog.brands)[number] | undefined;
  let bestScore = 0;
  for (const b of catalog.brands) {
    const s = hits(text, b.aliases);
    if (s > bestScore) [best, bestScore] = [b, s];
  }
  return best;
}

export interface WarningLightsAnswer {
  colors: typeof catalog.colors;
  rule: string;
  brand?: { names: string[]; specific: { name: string; meaning: string; manual_says: string }[]; note?: string };
  brand_not_found?: string;
  matches: (Light & { group: "general" | "ev" })[];
  brand_lights?: { brands: string[]; name: string; meaning: string; manual_says: string }[]; // brand-specific lights named in the query
  other_lights?: string[]; // names only, when nothing matched
  source: string;
}

export function warningLights(i: { brand?: string; query?: string; electric?: boolean } = {}): WarningLightsAnswer {
  const out: WarningLightsAnswer = { colors: catalog.colors, rule: catalog.rule, matches: [], source: catalog.source };
  if (i.brand) {
    const b = findBrand(i.brand);
    if (b) out.brand = { names: b.names, specific: b.specific, ...("note" in b && b.note ? { note: b.note as string } : {}) };
    else out.brand_not_found = i.brand;
  }
  const q = i.query ?? "";
  const scored = [
    ...catalog.general.map((l) => ({ ...l, group: "general" as const })),
    ...catalog.ev.map((l) => ({ ...l, group: "ev" as const })),
  ]
    .map((l) => ({ l, s: q ? hits(q, [...l.aliases, l.name]) : 0 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  out.matches = scored.slice(0, 4).map((x) => x.l);
  if (q) {
    // Latin names like EPC, STOP, e-POWER, KEY, DPD are brand-specific: match them in any brand.
    const words = norm(q).split(/[^a-z0-9-]+/).filter((w) => w.length >= 3);
    const bl = catalog.brands.flatMap((b) =>
      b.specific.filter((f) => words.some((w) => norm(f.name).includes(w))).map((f) => ({ brands: b.names, ...f })),
    );
    if (bl.length) out.brand_lights = bl.slice(0, 4);
  }
  if (!out.matches.length && !out.brand_lights) {
    out.other_lights = [...catalog.general, ...(i.electric !== false ? catalog.ev : [])].map((l) => l.name);
  }
  return out;
}
