import catalog from "../../data/multimedia.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";

/**
 * Multimedia fault: first check the vehicle card for an installation by an external supplier.
 * - installed by an external supplier -> order / contact that supplier
 * - otherwise -> authorized garage (whatever the car's age or km)
 */
export interface MultimediaAnswer {
  check?: string;
  external_install: boolean | null;
  options: { when: string; target: "external_supplier" | "authorized"; steps: string[]; transport?: string }[];
  self_managed?: string;
}

export function multimedia(i: { external_install?: boolean; deal_name?: string } = {}): MultimediaAnswer {
  const kind = i.deal_name ? dealKind(i.deal_name) : null;
  if (isSelfManaged(kind)) {
    return { external_install: i.external_install ?? null, options: [], self_managed: "ללא אחזקה: לא מגיע ללקוח כלום. הוא מתנהל עצמאית" };
  }
  const t = catalog.original.transport;
  const transport = kind === "dry" ? t.dry : kind ? t.wet : `רטוב או השכרה: ${t.wet}. ${t.dry}`;
  const ext = { when: catalog.external.title, target: "external_supplier" as const, steps: catalog.external.steps };
  const orig = { when: catalog.original.title, target: "authorized" as const, steps: catalog.original.steps, transport };
  if (i.external_install === true) return { external_install: true, options: [ext] };
  if (i.external_install === false) return { external_install: false, options: [orig] };
  return { check: catalog.check, external_install: null, options: [ext, orig] };
}
