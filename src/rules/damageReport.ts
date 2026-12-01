import catalog from "../../data/damage_report.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";

/**
 * Damage report (דוח נזק) after an accident: what to collect from the customer, then send it for signature,
 * and only after the signature open the orders to the garage and the branch.
 * Wet, rental and dry deals. Not dry without maintenance (the customer handles everything himself).
 */

export interface ReportSection {
  title: string;
  items: string[];
}

export interface DamageReport {
  applies: boolean | null; // null = deal unknown
  note?: string;
  sections: ReportSection[];
  after: string[];
}

type Section = { id: string; title: string; items: string[]; only_with_third_party?: boolean };

export function damageReport(opts: { deal_name?: string; third_party?: boolean } = {}): DamageReport {
  const kind = opts.deal_name ? dealKind(opts.deal_name) : null;
  if (isSelfManaged(kind)) {
    return { applies: false, note: "ללא אחזקה: הלקוח מתנהל עצמאית, אנחנו לא ממלאים דוח נזק", sections: [], after: [] };
  }
  // Without a third party (self damage) the third-party section is skipped
  const sections = (catalog.sections as Section[])
    .filter((s) => !(s.only_with_third_party && opts.third_party === false))
    .map((s) => ({ title: s.title, items: s.items }));
  return {
    applies: kind ? true : null,
    ...(opts.third_party !== false ? { note: catalog.partial_third_party_note } : {}),
    sections,
    after: catalog.after,
  };
}
