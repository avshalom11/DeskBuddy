import { readFileSync } from "node:fs";
import type { Person, PrivateContacts } from "../rules/contacts.ts";

const read = (path: string): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    return {};
  }
};

/** Merge data/raw/procedure_contacts.json and data/raw/supplier_contacts.json. Missing files = roles only. */
export function loadPrivateContacts(procedurePath: string, supplierPath: string): PrivateContacts {
  const p = read(procedurePath) as Partial<PrivateContacts>;
  const s = read(supplierPath);
  return {
    ...p,
    ...(s.hatzav_whatsapp ? { hatzav_whatsapp: s.hatzav_whatsapp as Person } : {}),
    ...(Array.isArray(s["רונגד"]) ? { rongad_staff: s["רונגד"] as Person[] } : {}),
  };
}
