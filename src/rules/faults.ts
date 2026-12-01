import catalog from "../../data/faults.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";
import { towOrders, type TowOrder } from "./towing.ts";

export type FaultCategory = "drive_urgent" | "tow_urgent" | "exception" | "scheduled";
export type ExceptionWindow = "within_week" | "within_two_weeks";

/** The bot's own classification for a fault the technical department has not defined. */
export interface FaultEstimate {
  category: FaultCategory;
  window?: ExceptionWindow; // exception only: within a week, or within the next two weeks
  reason?: string; // one short Hebrew line: why
}

export interface Fault {
  id: string;
  category: FaultCategory | null; // null = known case the technical department has not defined
  label: string;
  hint: string;
  note?: string;
}

export interface FaultDecision {
  found: boolean;
  category: FaultCategory | null;
  categoryLabel: string | null;
  label: string | null;
  instructions: string[]; // Hebrew, shown to the rep
  source: string;
  tow_orders?: TowOrder[]; // when towing: the two orders to open
  self_managed?: string; // the deal gives nothing: the customer handles the fault himself
  estimated?: boolean; // true when the category is the bot's estimate, not the procedure
  window?: string; // exception: the booking window, in Hebrew
}

export const FAULTS = catalog.faults as Fault[];
const CATEGORIES = catalog.categories as Record<FaultCategory, { label: string; instruction: string }>;

const UNKNOWN: FaultDecision = {
  found: false,
  category: null,
  categoryLabel: null,
  label: null,
  instructions: [
    "התקלה לא מוגדרת ברשימה שאישרה המחלקה הטכנית. סווג אותה בעצמך לפי התיאור (בלת\"ם בגרירה / בלת\"ם בנסיעה / חריגה / לפי זמינות) וקרא שוב עם estimate.",
  ],
  source: catalog.source,
};

/** Look up a fault picked by the model. The model only chooses the id; the decision comes from the catalog. */
export function decideFault(faultId: string, dealName?: string, time?: string, estimate?: FaultEstimate): FaultDecision {
  let d = decideFaultOnly(faultId);
  // The procedure wins. An estimate is used only where the procedure has no category.
  if (d.category === null && estimate && CATEGORIES[estimate.category]) d = applyEstimate(d, estimate);
  const kind = dealName ? dealKind(dealName) : null;
  if (isSelfManaged(kind)) {
    d.self_managed = "ללא אחזקה: לא מגיע ללקוח כלום בתקלות. הוא מתנהל עצמאית";
    return d;
  }
  if (d.category === "tow_urgent") d.tow_orders = towOrders(kind, { context: "fault", time });
  return d;
}

function applyEstimate(d: FaultDecision, e: FaultEstimate): FaultDecision {
  const cat = CATEGORIES[e.category];
  const window = e.category === "exception" ? WINDOWS[e.window ?? "within_two_weeks"] : undefined;
  return {
    ...d,
    category: e.category,
    categoryLabel: cat.label,
    instructions: [window ?? cat.instruction, ...(e.reason ? [e.reason] : []), catalog.estimate_note],
    estimated: true,
    ...(window ? { window } : {}),
  };
}

const WINDOWS = catalog.exception_windows as Record<ExceptionWindow, string>;

function decideFaultOnly(faultId: string): FaultDecision {
  const f = FAULTS.find((x) => x.id === faultId);
  if (!f) return UNKNOWN;

  const instructions: string[] = [];
  if (f.category) instructions.push(CATEGORIES[f.category].instruction);
  if (f.note) instructions.push(f.note);
  if (!f.category && !f.note) instructions.push(...UNKNOWN.instructions);

  return {
    found: true,
    category: f.category,
    categoryLabel: f.category ? CATEGORIES[f.category].label : null,
    label: f.label,
    instructions,
    source: catalog.source,
  };
}
