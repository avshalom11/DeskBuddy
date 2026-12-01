import catalog from "../../data/app_connection.json" with { type: "json" };
import { FORMS } from "./forms.ts";

/**
 * Connecting the customer to the car's app. Forms are handed over at delivery, filled with the customer
 * and sent to the apps mailbox. Expected connection time is in Israeli business days (Sun-Thu, holidays not counted).
 */
export interface AppAnswer {
  found: boolean;
  brand?: string;
  status?: "connect" | "pending" | "none";
  note?: string;
  forms?: { id: string; name: string; file: string }[];
  steps?: string[];
  extra?: string;
  expected?: string; // "7 ימי עסקים מקבלת הטפסים"
  expected_by?: string; // DD/MM/YYYY when a start date is given
  business_days_note?: string;
  known_brands?: string[];
}

const norm = (t: string) => t.toLowerCase().replace(/["'׳״`]/g, "").replace(/\s+/g, " ").trim();

export function findAppBrand(text: string) {
  const t = norm(text);
  return catalog.brands.find((b) => b.aliases.some((a) => t.includes(norm(a))));
}

/** Adds n Israeli business days (Sun-Thu). */
export function addBusinessDays(start: Date, n: number): Date {
  const d = new Date(start);
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    if (wd !== 5 && wd !== 6) left--;
  }
  return d;
}

const fmt = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

export function appConnection(i: { brand: string; start_date?: string }): AppAnswer {
  const b = findAppBrand(i.brand);
  if (!b) return { found: false, known_brands: catalog.brands.map((x) => x.name) };
  if (b.status !== "connect") return { found: true, brand: b.name, status: b.status as AppAnswer["status"], note: b.note };
  const forms = (b.forms ?? []).map((id) => ({ id, ...FORMS[id] }));
  const expected = `${b.days} ימי עסקים מ${b.from}`;
  let expected_by: string | undefined;
  if (i.start_date && /^\d{4}-\d{2}-\d{2}$/.test(i.start_date)) {
    expected_by = fmt(addBusinessDays(new Date(i.start_date + "T12:00:00"), b.days!));
  }
  return {
    found: true,
    brand: b.name,
    status: "connect",
    forms,
    steps: catalog.steps,
    ...(b.extra ? { extra: b.extra } : {}),
    expected,
    ...(expected_by ? { expected_by } : {}),
    business_days_note: catalog.business_days_note,
  };
}
