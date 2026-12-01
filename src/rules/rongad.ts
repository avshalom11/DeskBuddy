import catalog from "../../data/rongad.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";
import type { Person, PrivateContacts } from "./contacts.ts";

/**
 * Supplier Rongad (רונגד):
 * - service van to the customer's home within 72 hours: radar light (no body damage), driver-assist sensors,
 *   reverse sensors, original reverse cameras. Area: Be'er Sheva and north. Not Eilat.
 * - at their garage in Rishon LeZion: key coding, electrical faults in Champion cars (Skoda, Seat).
 * Ordering differs by deal: wet -> system order + email + WhatsApp; dry -> the customer orders himself.
 */

export type RongadService = "van" | "garage";

export interface RongadAnswer {
  service: RongadService;
  how: string;
  covers: string[];
  area?: string;
  out_of_area?: string;
  address?: string;
  steps: string[];
  transport?: string; // garage service: how the car gets to Rishon LeZion
  self_managed?: string;
  staff?: Person[]; // private: Rongad's people, only when the private contacts file exists
}

const fill = (s: string) => s.replace("{email}", catalog.contact.email).replace("{whatsapp}", catalog.contact.whatsapp);

export function rongad(
  opts: { service?: RongadService; deal_name?: string; customer_city?: string } = {},
  contacts: PrivateContacts = {},
): RongadAnswer {
  const service = opts.service ?? "van";
  const kind = opts.deal_name ? dealKind(opts.deal_name) : null;
  const part = service === "van" ? catalog.van : catalog.garage;
  const base = {
    service,
    how: part.how,
    covers: part.covers,
    ...(service === "van" ? { area: catalog.van.area } : { address: catalog.garage.address }),
  };
  if (isSelfManaged(kind)) {
    return { ...base, steps: [], self_managed: "ללא אחזקה: לא מגיע ללקוח כלום. הוא מתנהל עצמאית" };
  }
  const city = (opts.customer_city ?? "").trim();
  const outOfArea = service === "van" && catalog.van.not_covered_cities.includes(city) ? `${city}: מחוץ לאזור השירות של רונגד` : undefined;
  const orders =
    kind === "dry"
      ? catalog.orders.dry
      : kind === "wet" || kind === "rental"
        ? catalog.orders.wet
        : [...catalog.orders.wet.map((s) => "רטוב: " + s), ...catalog.orders.dry.map((s) => "יבש: " + s)];
  const transport =
    service === "garage"
      ? kind === "dry"
        ? catalog.garage.transport.dry
        : kind
          ? catalog.garage.transport.wet
          : `רטוב או השכרה: ${catalog.garage.transport.wet}. יבש: ${catalog.garage.transport.dry}`
      : undefined;
  return {
    ...base,
    ...(outOfArea ? { out_of_area: outOfArea } : {}),
    ...(transport ? { transport } : {}),
    steps: orders.map(fill),
    ...(contacts.rongad_staff?.length ? { staff: contacts.rongad_staff } : {}),
  };
}
