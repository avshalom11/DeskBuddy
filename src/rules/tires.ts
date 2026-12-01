import catalog from "../../data/tires.json" with { type: "json" };
import upgraded from "../../data/upgraded_tires.json" with { type: "json" };
import type { PrivateContacts } from "./contacts.ts";
import { dealKind, isSelfManaged } from "./deals.ts";

/**
 * Tyres (צמיגים).
 * Wet / rental: send the customer to a tyre shop in his area, after checking the shop has his tyre size.
 *   Transport only by availability, if he insists. A flat tyre: offer a technician first (inflation kit / spare),
 *   then book the shop. Order: transport "עצמי", supplier "חצב מנוי צמיגים".
 * Dry: only if "מרכיב צמיגים" is ticked on the vehicle card, and only for wear (not damage).
 *   Order: transport "עצמי", supplier "חצב לא מנוי".
 * Dry without maintenance: nothing.
 */

export interface TireInput {
  deal_name?: string;
  flat?: boolean; // a puncture right now
  wants_transport?: boolean; // the customer asks us to move the car
  tire_component_checked?: boolean; // dry: is "מרכיב צמיגים" ticked on the vehicle card
  cause?: "wear" | "damage"; // dry: worn tyres vs. damage
  client_company?: string; // the leasing client (employer), for upgraded tyres
  saturday?: boolean; // Saturday: damage only, Saturday shops list
}

const norm = (t: string) => t.replace(/["'׳״]/g, "").replace(/\s+/g, " ").trim();

/** Clients entitled to upgraded ("European") tyres instead of regular ("Chinese") ones. Stock in the sheet is ignored. */
export function tireGrade(company?: string): { grade: string; client_group?: string; note: string } | null {
  if (!company) return null;
  const c = norm(company);
  const hit = upgraded.clients.find((g) => g.aliases.some((a) => c.includes(norm(a)) || norm(a).includes(c)));
  return hit
    ? { grade: upgraded.names.upgraded, client_group: hit.group, note: upgraded.note }
    : { grade: upgraded.names.regular, note: upgraded.note };
}

export interface TireAnswer {
  entitled: boolean | null; // null = needs a check / unknown deal
  steps: string[];
  order?: { transport: string; supplier: string };
  shops_source?: string;
  needs?: string;
  note?: string;
  tire_grade?: { grade: string; client_group?: string; note: string };
  saturday?: { hatzav_call_center: string; whatsapp_to: string[] };
}

/**
 * Saturday: wear is not handled, only damage (puncture / tear). Shops only from the Saturday list;
 * call the shop first (answered? has the size?), then send the customer, then the Hatzav order and a WhatsApp photo.
 */
export function tires(i: TireInput, contacts: PrivateContacts = {}): TireAnswer {
  const a = tiresWeekday(i);
  if (!i.saturday || a.entitled === false && !a.needs) return a;
  const sat = catalog.saturday;
  const cause = i.flat ? "damage" : i.cause;
  if (cause === "wear") return { entitled: false, steps: [], note: sat.only_damage + ". לתאם ביום חול" };
  if (cause === undefined) return { ...a, entitled: null, needs: (a.needs ? a.needs + " " : "") + "זה בלאי או נזק (פנצ'ר / קרע)? בשבת רק נזק" };
  // damage on Saturday: dry deals cover wear only, so nothing; wet / rental follow the Saturday steps
  if (a.order?.supplier === catalog.dry.order.supplier) return { entitled: false, steps: [], note: catalog.dry.if_checked + ". " + sat.only_damage };
  return {
    ...a,
    steps: [sat.only_damage, ...(i.flat ? catalog.wet.flat : []), ...sat.steps],
    shops_source: sat.shops_source,
    saturday: {
      hatzav_call_center: sat.hatzav_call_center,
      whatsapp_to: [
        "הפנצ'רייה",
        contacts.hatzav_whatsapp ? `${contacts.hatzav_whatsapp.name} מחצב, ${contacts.hatzav_whatsapp.phone ?? ""}`.trim() : sat.hatzav_whatsapp_role,
      ],
    },
  };
}

function tiresWeekday(i: TireInput): TireAnswer {
  const kind = i.deal_name ? dealKind(i.deal_name) : null;
  if (isSelfManaged(kind)) return { entitled: false, steps: [], note: "ללא אחזקה: לא מגיע ללקוח כלום" };
  if (!kind) return { entitled: null, steps: [], needs: "מה סוג העסקה?" };

  if (kind === "dry") {
    const d = catalog.dry;
    if (i.tire_component_checked === undefined) return { entitled: null, steps: [], needs: d.check };
    if (!i.tire_component_checked) return { entitled: false, steps: [], note: d.if_not_checked };
    if (i.cause === "damage") return { entitled: false, steps: [], note: d.if_checked };
    const grade = tireGrade(i.client_company);
    return {
      ...(grade ? { tire_grade: grade } : {}),
      entitled: i.cause === "wear" ? true : null,
      steps: [d.if_checked, ...catalog.wet.steps],
      order: d.order,
      shops_source: catalog.shops_source,
      ...(i.cause === undefined ? { needs: "זה בלאי או נזק?" } : {}),
    };
  }

  const w = catalog.wet;
  const steps = [...(i.flat ? w.flat : []), ...w.steps, ...(i.wants_transport ? [w.wants_transport] : [])];
  const grade = tireGrade(i.client_company);
  return { entitled: true, steps, order: w.order, shops_source: catalog.shops_source, ...(grade ? { tire_grade: grade } : {}) };
}
