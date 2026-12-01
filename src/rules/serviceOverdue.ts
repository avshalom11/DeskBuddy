import catalog from "../../data/service_overdue.json" with { type: "json" };
import { dealKind } from "./deals.ts";

/**
 * Service overdue (חריגה מטיפול): wet and rental deals only. 1,500 km or more past the due service
 * (due at 15,000, now at 16,500 or more) the customer signs an "exception" form on the damage report,
 * and the pickup is scheduled on the operations team with a note.
 */
export interface OverdueInput {
  deal_name?: string;
  due_km?: number; // the service the car was due for (e.g. 15000)
  current_km?: number; // odometer now
  signed?: boolean; // did the customer sign the form (omit if not asked yet)
}

export interface OverdueAnswer {
  applies: boolean | null; // null = depends on what is missing
  reason?: string;
  needs?: string[];
  overdue_km?: number;
  form?: { name: string; fields: { field: string; value: string }[]; then: string };
  schedule?: { who: string; date: string; date_note: string; notes: string };
  refused?: { steps: string; say_to_customer: string; example: string };
  source: string;
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function serviceOverdue(i: OverdueInput): OverdueAnswer {
  const base = { source: catalog.source };
  const kind = i.deal_name ? dealKind(i.deal_name) : null;
  if (kind && !catalog.applies_to.includes(kind)) return { ...base, applies: false, reason: catalog.not_applicable };
  const needs: string[] = [];
  if (!i.deal_name) needs.push("סוג העסקה (רטוב או השכרה)");
  if (i.due_km == null) needs.push('באיזה טיפול הרכב היה צריך להיות (ק"מ)');
  if (i.current_km == null) needs.push('כמה ק"מ יש לרכב עכשיו');
  if (i.due_km == null || i.current_km == null) return { ...base, applies: null, needs };

  const over = i.current_km - i.due_km;
  if (over < catalog.threshold_km) return { ...base, applies: false, overdue_km: Math.max(0, over), reason: catalog.under_threshold };

  const fill = (s: string) => s.replace("{over}", fmt(over)).replace("{due}", fmt(i.due_km!));
  const signedWord = i.signed === false ? "לא חתם" : i.signed === true ? "חתם" : "חתם / לא חתם";
  return {
    ...base,
    applies: kind ? true : null,
    ...(needs.length ? { needs } : {}),
    overdue_km: over,
    form: { name: catalog.form.name, fields: catalog.form.fields.map((f) => ({ field: f.field, value: fill(f.value) })), then: catalog.form.then },
    schedule: {
      who: catalog.schedule.who,
      date: catalog.schedule.date,
      date_note: catalog.schedule.date_note,
      notes: catalog.schedule.notes_template.replace("{signed}", signedWord),
    },
    ...(i.signed === true ? {} : { refused: catalog.refused }),
  };
}
