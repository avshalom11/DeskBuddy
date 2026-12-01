import catalog from "../../data/test_drive.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";
import type { PrivateContacts } from "./contacts.ts";
export type { PrivateContacts } from "./contacts.ts";

/**
 * Calling an inspector for a test drive by a safety officer (פתיחת מפקח). Every step is mandatory.
 * People are referred to by role; real names come only from the private contacts file, when given.
 */
export interface TestDriveInput {
  shift?: "day" | "evening"; // evening shift (from 17:00): approval from the region's technical person
  time?: string; // HH:MM now; decides the shift when shift is not given
  car_number?: string;
  deal_name?: string;
}
export interface TestDriveAnswer {
  entitled?: false;
  note?: string;
  when: string;
  mandatory: string;
  steps: string[];
  find_contacts: string;
  source: string;
}

export function testDriveInspector(i: TestDriveInput = {}, contacts: PrivateContacts = {}): TestDriveAnswer {
  const approver = contacts.test_drive_approver ?? catalog.roles.approver;
  const cc = contacts.test_drive_cc ?? catalog.roles.cc;
  const base = { when: catalog.when, mandatory: catalog.mandatory, find_contacts: catalog.find_contacts, source: catalog.source };
  if (i.deal_name && isSelfManaged(dealKind(i.deal_name))) return { ...base, entitled: false, note: catalog.not_entitled, steps: [] };
  const a = catalog.approval;
  const shift = i.shift ?? (i.time ? (i.time >= catalog.evening_from ? "evening" : "day") : undefined);
  const approval = (shift === "evening" ? a.evening : shift === "day" ? a.day : a.both).replace("{approver}", approver);
  const car = i.car_number?.trim() || "+ מספר רכב";
  const steps = catalog.steps.map((s) =>
    s
      .replace("{approval}", approval)
      .replace("{car_title}", i.car_number ? ` (${i.car_number})` : "")
      .replace("{car}", car)
      .replace("{cc}", cc),
  );
  return { ...base, steps };
}
