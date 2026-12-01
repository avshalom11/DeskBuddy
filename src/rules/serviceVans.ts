import catalog from "../../data/service_vans.json" with { type: "json" };
import { dealKind } from "./deals.ts";
import { withName, type PrivateContacts } from "./contacts.ts";

/**
 * Service vans (ניידות שירות): technicians who come to the customer.
 * Wet / rental: every service in the list. Dry: rescue only (jump start without battery replacement, flat tyre),
 * within 3 hours. Dry without maintenance: none.
 */

interface Service {
  id: string;
  label: string;
  arrival: "same_day" | "within_3h" | null;
  not_covered?: string;
  wet_note?: string; // what the van does in wet / rental deals, when it differs from dry
  dry?: boolean | string; // dry deals: false = not covered, true = covered, text = covered in a limited way
  hint: string;
}

export type Fleet = "single" | "company";

export const SERVICES = catalog.services as Service[];
const ARRIVAL = catalog.arrival as Record<"same_day" | "within_3h", string>;
const BY_DEAL = catalog.by_deal as Record<string, "all" | "rescue_only" | "none">;

export interface VanAnswer {
  service: string | null;
  eligible: boolean | null; // null = depends on what is not defined yet / unknown deal
  arrival?: string;
  note: string;
  fleet?: string; // winter check: who asked
  how?: string;
  steps?: string[];
  needs?: string;
}

/**
* Winter check: wet and rental deals only (most requests come from the IDF).
 * One car (private person) -> open our service van for "בדיקת חורף".
 * A big company with several cars -> a van with a safety officer checks all cars on one day in one place,
 * coordinated through the customer's account manager.
 */
function winterCheck(dealName?: string, fleet?: Fleet, contacts: PrivateContacts = {}): VanAnswer {
  const w = catalog.winter_check;
  // Only wet and rental deals get a winter check.
  const kind = dealName ? dealKind(dealName) : null;
  if (kind && !w.applies_to.includes(kind)) return { service: "בדיקת חורף", eligible: false, note: w.not_entitled };
  if (!kind) return { service: "בדיקת חורף", eligible: null, note: w.ask_deal, needs: w.ask_deal };
  if (!fleet) return { service: "בדיקת חורף", eligible: true, note: w.ask, needs: w.ask };
  if (fleet === "single") return { service: "בדיקת חורף", eligible: true, fleet: w.single.label, note: "ניידת שירות שלנו", steps: w.single.steps };
  const role = "האחראי על ניידות השירות";
  const steps = w.company.steps.map((s) => s.replace(role, withName(role, contacts.winter_check_van_coordinator)));
  return { service: "בדיקת חורף", eligible: true, fleet: w.company.label, how: w.company.how, note: "יום מרוכז דרך מנהל תיק הלקוח", steps };
}

export function serviceVan(serviceId: string, dealName?: string, fleet?: Fleet, contacts: PrivateContacts = {}): VanAnswer {
  if (serviceId === "winter_check") return winterCheck(dealName, fleet, contacts);
  const s = SERVICES.find((x) => x.id === serviceId);
  if (!s) {
    return { service: null, eligible: false, note: "השירות הזה לא ברשימה של ניידות השירות." };
  }
  if (s.not_covered) return { service: s.label, eligible: false, note: s.not_covered };

  const arrival = ARRIVAL[s.arrival!];
  const kind = dealName ? dealKind(dealName) : null;
  const level = kind ? BY_DEAL[kind] : undefined;
  if (level === "all") return { service: s.label, eligible: true, arrival, note: s.wet_note ?? "מגיע ללקוח" };
  if (level === "none") return { service: s.label, eligible: false, note: "בעסקה הזו לא מגיעה ניידת שירות" };
  if (level === "rescue_only") {
    if (!s.dry) return { service: s.label, eligible: false, note: `ביבש לא מגיעה ניידת לזה. ${catalog.dry_note}` };
    const limited = typeof s.dry === "string" ? s.dry : "מגיע ללקוח";
    return { service: s.label, eligible: true, arrival, note: limited };
  }
  return {
    service: s.label,
    eligible: null,
    arrival,
    note: dryHint(s),
  };
}

function dryHint(s: Service): string {
  const dry = !s.dry ? "ביבש לא מגיע" : typeof s.dry === "string" ? `ביבש: ${s.dry}` : "ביבש מגיע";
  return `תלוי בעסקה: ברטוב ובהשכרה מגיע. ${dry}. ביבש ללא אחזקה לא מגיע.`;
}

export const SERVICE_GUIDE = SERVICES.map((s) => `${s.id}: ${s.hint}`).join("\n");
