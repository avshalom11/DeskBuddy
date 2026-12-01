import catalog from "../../data/deals.json" with { type: "json" };

/**
 * What a customer gets, by deal type. The deal type is read from the deal NAME as it appears in the system:
 * any name with "השכרה" is rental, with "רטוב" is wet operational, with "יבש" (or a known dry variant) is dry.
 */

export type DealKind = "wet" | "rental" | "dry_no_maintenance" | "dry";

interface Category {
  label: string;
  match: string[];
  summary: string;
  has_transport: boolean;
  self_managed?: boolean; // nothing is due: the customer handles everything himself
  entitlements: Record<string, string>;
  note?: string;
}

const CATS = catalog.categories as Record<DealKind, Category>;
// Rental first: "השכרה" wins over anything else in the name. "ללא אחזקה" before plain dry.
const ORDER: DealKind[] = ["rental", "wet", "dry_no_maintenance", "dry"];

export function isSelfManaged(kind: DealKind | null): boolean {
  return !!kind && !!CATS[kind].self_managed;
}

export function dealKind(dealName: string): DealKind | null {
  const n = dealName.replace(/\s+/g, " ").trim();
  for (const k of ORDER) if (CATS[k].match.some((m) => n.includes(m))) return k;
  return null;
}

export interface DealAnswer {
  found: boolean;
  deal_name: string;
  kind: DealKind | null;
  label: string | null;
  summary: string;
  has_transport: boolean | null;
  self_managed?: boolean;
  entitlements: Record<string, string>;
  note?: string;
  verify_steps?: string[]; // how to check נספח א' in the system
}

/** topic: one entitlement key (שינוע, טיפולים...) to answer only that; omit for everything. */
export function dealEntitlements(dealName: string, topic?: string, subtype?: ReplacementType): DealAnswer {
  const kind = dealKind(dealName);
  if (!kind) {
    return {
      found: false,
      deal_name: dealName,
      kind: null,
      label: null,
      summary: "לא זיהיתי את סוג העסקה מהשם. צריך לבדוק בנספח א'.",
      has_transport: null,
      entitlements: {},
      verify_steps: catalog.verify_steps,
    };
  }
  const c = CATS[kind];
  let ent = topic && c.entitlements[topic] ? { [topic]: c.entitlements[topic] } : { ...c.entitlements };
  // Wet: spell out the replacement-car rule for the deal's sub-type (or both when unknown)
  if (kind === "wet" && (!topic || topic === "רכב חלופי" || topic === "שינוע")) {
    const t = replacementType(dealName, subtype);
    const lines = t ? [replacementRule(t)] : [replacementRule("k2k"), replacementRule("end_of_day")];
    if (!topic || topic === "רכב חלופי") ent["רכב חלופי"] = lines.map((l) => l.text).join(". ");
    if ((!topic || topic === "שינוע") && t !== "end_of_day") {
      ent["שינוע"] = t === "k2k" ? `מגיע. ${REPL.k2k.transport}` : `מגיע. ב-K2K: ${REPL.k2k.transport}`;
    }
  }
  return {
    found: true,
    deal_name: dealName,
    kind,
    label: c.label,
    summary: c.summary,
    has_transport: c.has_transport,
    ...(c.self_managed ? { self_managed: true } : {}),
    entitlements: ent,
    ...(c.note ? { note: c.note } : {}),
    // Dry deals vary: always tell the rep how to confirm in נספח א'
    ...(kind === "dry" ? { verify_steps: catalog.verify_steps } : {}),
  };
}

export const ENTITLEMENT_TOPICS = [...new Set(Object.values(CATS).flatMap((c) => Object.keys(c.entitlements)))];

export interface CardStatus {
  found: boolean;
  meaning?: string;
  action: string;
}

/** What to do when the vehicle card opens in a warning color. */
export type CardWhere = "whole_window" | "alert_on_open" | "inside_card";

/**
 * Vehicle card warnings. Yellow = the whole window opens yellow (sold car, after-sale).
 * Red = a red alert pops up when opening the card (the parent company's car).
 * Yellow highlights or pink text INSIDE a normally opened card mean nothing: the car is ours.
 */
export function cardStatus(color: string, message = "", where?: CardWhere): CardStatus {
  if (where === "inside_card") return { found: true, meaning: "רכב שלנו", action: catalog.card_inside_note };
  const rules = catalog.card_status as Array<{ color: string; where: CardWhere; text?: string; meaning: string; action: string }>;
  const hit = rules.find((r) => color.includes(r.color) && (!where || where === r.where));
  if (!hit) return { found: false, action: "המצב הזה לא מוגדר אצלי. צריך לבדוק מול ראש הצוות." };
  return { found: true, meaning: hit.meaning, action: hit.action };
}

/** Wet deals come as K2K (key for key) or end-of-day. Rental works like K2K. */
export type ReplacementType = "k2k" | "end_of_day";

const REPL = catalog.replacement as Record<ReplacementType, { label: string; match: string[]; text: string; transport?: string }>;

export function replacementType(dealName = "", explicit?: ReplacementType): ReplacementType | null {
  const kind = dealKind(dealName);
  if (kind === "rental") return "k2k";
  if (explicit) return explicit;
  for (const k of ["k2k", "end_of_day"] as ReplacementType[]) if (REPL[k].match.some((m) => dealName.includes(m))) return k;
  return null;
}

export function replacementRule(t: ReplacementType): { label: string; text: string; transport?: string } {
  return REPL[t];
}
