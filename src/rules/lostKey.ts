import catalog from "../../data/lost_key.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";
import { towOrders, type TowOrder } from "./towing.ts";

/**
 * Lost key (איבוד מפתח). Always first: a damage report like an accident report, no third party, signed by the customer.
 * Then an order to the key supplier (אבי מנעולים, "אומנות הפריצה" in the system):
 * - spare key at the customer: the supplier calls within 2 business days and comes to duplicate it
 * - no spare: the supplier checks if the cylinder can be duplicated on site; if not, the car goes to him
 *   (towed after the damage report is signed; two orders as in every tow, so a replacement car is due:
 *   wet / rental -> the branch delivers it, dry -> the customer picks it up at the branch)
 */

export interface LostKeyAnswer {
  supplier: { name: string; system_name: string; phone: string; address: string; area_note: string };
  damage_report: string[];
  steps: string[];
  transport?: string;
  tow_orders?: TowOrder[]; // without a spare, if on-site duplication is not possible
  self_managed?: string;
  needs?: string;
}

export function lostKey(opts: { has_spare?: boolean; deal_name?: string } = {}): LostKeyAnswer {
  const s = catalog.supplier;
  const supplier = { name: s.name, system_name: s.system_name, phone: s.phone, address: s.address, area_note: s.area_note };
  const kind = opts.deal_name ? dealKind(opts.deal_name) : null;
  if (isSelfManaged(kind)) {
    return { supplier, damage_report: [], steps: [], self_managed: "ללא אחזקה: לא מגיע ללקוח כלום. הוא מתנהל עצמאית" };
  }
  if (opts.has_spare === undefined) {
    return { supplier, damage_report: catalog.damage_report, steps: [], needs: "יש ללקוח מפתח רזרבי?" };
  }
  if (opts.has_spare) return { supplier, damage_report: catalog.damage_report, steps: catalog.with_spare };
  const t = catalog.without_spare_transport;
  const transport = kind === "dry" ? t.dry : kind === "wet" || kind === "rental" ? t.wet : t.unknown;
  const tow_orders = towOrders(kind, { context: "lost_key", destination: `אבי מנעולים, ${s.address}` });
  return { supplier, damage_report: catalog.damage_report, steps: catalog.without_spare, transport, tow_orders };
}
