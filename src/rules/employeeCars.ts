import catalog from "../../data/employee_cars.json" with { type: "json" };

/**
 * Company employee cars and demo cars.
 * - Demo cars: the garage rules (nearest centre; accidents at company-owned centres); tow when needed; no replacement car.
 * - parent-company admin / parent-company self-employed union: service and repairs at the nearest service centre
 *   (franchisees allowed); accidents only at company-owned centres; periodic service by the employee himself;
 *   replacement via the vehicle officer, except out of hours with a disabled car (then the call centre handles it);
 *   tows by phone to Blue Premium, then an update email to the towing desk.
 * - branch-company employees: regular operations through the branches.
 */
export type EmployeeGroup = "parent" | "demo" | "branches";
export type EmployeeTopic = "service" | "repair" | "fault" | "accident" | "tow";

export interface EmployeeCarsInput {
  group?: EmployeeGroup;
  topic?: EmployeeTopic;
  disabled?: boolean; // can the car be driven?
  time?: string; // HH:MM, Israel time
}
export interface EmployeeCarsAnswer {
  group?: string;
  needs?: string;
  garage?: string;
  steps: string[];
  source: string;
}

export function findEmployeeGroup(text: string): EmployeeGroup | undefined {
  for (const [id, g] of Object.entries(catalog.groups)) if (g.aliases.some((a) => text.includes(a))) return id as EmployeeGroup;
  return undefined;
}

export function employeeCars(i: EmployeeCarsInput, contacts: { vehicle_officer?: string } = {}): EmployeeCarsAnswer {
  const base = { source: catalog.source };
  if (!i.group) return { ...base, needs: "איזה סוג רכב: עובד חברת האם מנהלה / איחוד עוסקים, רכב הדגמה, או עובד חברת הסניפים? " + catalog.differences, steps: [] };
  const label = catalog.groups[i.group].label;

  if (i.group === "branches") {
    const p = catalog.branches;
    const steps = i.topic === "accident" ? [p.accident] : i.topic === "tow" ? [p.tow, p.all] : [p.all];
    return { ...base, group: label, steps };
  }

  const c = catalog.parent;
  if (i.group === "demo") {
    // Demo cars: garage rules; tow when needed; never a replacement car.
    const garage = i.topic === "accident" ? c.garage.accident : c.garage.service_or_repair;
    const steps = [catalog.demo.covered, ...(i.topic === "service" ? [] : [...(i.disabled !== false ? [catalog.demo.tow] : []), catalog.demo.no_replacement])];
    return { ...base, group: label, garage, steps };
  }
  const officer = contacts.vehicle_officer ? `${catalog.roles.vehicle_officer} (${contacts.vehicle_officer})` : catalog.roles.vehicle_officer;
  const fill = (s: string) => s.replace("{officer}", officer);
  const garage = i.topic === "accident" ? c.garage.accident : c.garage.service_or_repair;

  if (i.topic === "service") return { ...base, group: label, garage, steps: c.service };
  if (i.topic === "tow") return { ...base, group: label, steps: c.tow };

  // fault / accident / repair: who handles the replacement car
  const { from, to } = catalog.office_hours;
  const inHours = i.time ? i.time >= from && i.time < to : undefined;
  let replacement: string[];
  const r = c.replacement;
  if (i.disabled === true && inHours === false) replacement = [r.after_hours_disabled];
  else if (i.disabled === true && inHours === true) replacement = [fill(r.in_hours_disabled)];
  else if (i.disabled === false && inHours === true) replacement = [fill(r.office_hours)];
  else if (i.disabled === false && inHours === false) replacement = [fill(r.after_hours_driving)];
  else replacement = [fill(r.office_hours), fill(r.in_hours_disabled), r.after_hours_disabled, fill(r.after_hours_driving)];
  const steps = [...replacement, ...(i.disabled ? ["אם צריך גרירה: " + c.tow.join(". ")] : [])];
  return { ...base, group: label, garage, steps };
}
