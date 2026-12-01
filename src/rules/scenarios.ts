import { decideGarage, isYoungerThan, MAX_AGE_YEARS_FOR_AUTHORIZED, MAX_KM_FOR_AUTHORIZED } from "./garage.ts";
import { decideTransport, type DistanceFn } from "./transport.ts";
import { dealKind, isSelfManaged, replacementType, type DealKind, type ReplacementType } from "./deals.ts";
import type { CoverageEntry, GarageDecision, JobKind, Powertrain, TransportDecision } from "./types.ts";

/**
 * Routing when the rep does not know everything.
 * - road date given as a year only ("2023"): find the month in that year where the 3-year rule flips
 * - odometer unknown: try both sides of 100,000 km
 * Every combination is decided by the normal rules; combinations with the same outcome are merged.
 * If all agree, the answer is unconditional and the rep does not need the missing detail.
 */

export interface RouteInput {
  make: string;
  powertrain: Powertrain;
  road_date: string; // YYYY, YYYY-MM or YYYY-MM-DD
  odometer_km?: number;
  job_kind: JobKind;
  customer_city: string;
  deal_name?: string; // the deal name as shown in the system; changes transport and fault handling
  deal_subtype?: ReplacementType; // wet deals: k2k or end_of_day, if the rep knows it
  visit?: "maintenance" | "fault"; // periodic service vs. a fault
}

/** Deal rules on top of the garage rules. Dry deals: no transport; a fault goes to the authorized garage, booked by the customer. */
export function applyDeal(
  garage: GarageDecision,
  transport: TransportDecision,
  kind: DealKind | null,
  visit?: "maintenance" | "fault",
  repl: ReplacementType | null = null,
): { garage: GarageDecision; transport: TransportDecision } {
  if (isSelfManaged(kind)) {
    return {
      garage: { target: "self_managed", reasons: ["ללא אחזקה: לא מגיע ללקוח כלום, הוא מתנהל עצמאית"] },
      transport: { provider: "none", needsConfirmation: false, reasons: ["ללא אחזקה: אין שינוע"] },
    };
  }
  if (kind === "rental" || kind === "wet") {
    // K2K and rental: no supplier transport (Solo / test centre). The branch moves the car, also to a Solo or general garage.
    if (transport.provider === "solo") {
      if (repl === "k2k") {
        const label = kind === "rental" ? "השכרה" : "K2K";
        return {
          garage,
          transport: {
            provider: "branch_driver",
            needsConfirmation: false,
            reasons: [`${label}: אין שינוע ספק. השינוע על ידי הסניף, גם למוסך סולו או כללי`],
          },
        };
      }
      if (repl === null) {
        return {
          garage,
          transport: {
            ...transport,
            needsConfirmation: true,
            reasons: [...transport.reasons, "אם העסקה K2K: אין שינוע סולו, השינוע על ידי הסניף"],
            check: "אם העסקה K2K: לשבץ שינוע של הסניף במקום סולו",
          } as TransportDecision,
        };
      }
    }
    return { garage, transport };
  }
  if (kind !== "dry") return { garage, transport };
  const noTransport: TransportDecision = {
    provider: "none",
    needsConfirmation: false,
    reasons: ["יבש: לשבץ על שינוע עצמי, הלקוח מגיע בעצמו"],
  };
  if (visit === "maintenance") {
    return {
      garage: { ...garage, reasons: [...garage.reasons, "יבש: טיפול רק אם רשום בנספח א'. שולחים הזמנה, הלקוח מתאם בעצמו"] },
      transport: noTransport,
    };
  }
  return {
    garage: { target: "authorized", reasons: ["יבש: תקלה, הלקוח קובע תור בעצמו במורשה, בלי הזמנה מאיתנו"] },
    transport: noTransport,
  };
}

export interface Scenario {
  conditions: string[]; // Hebrew, e.g. "עלה לכביש עד 10/2023"
  garage: GarageDecision;
  transport: TransportDecision;
}

export type RouteResult =
  | { conditional: false; garage: GarageDecision; transport: TransportDecision; unknown_but_irrelevant: string[] }
  | { conditional: true; scenarios: Scenario[]; note?: string };

/** Month-only dates use the last day of the month, so near the boundary the car counts as younger. */
export function parseRoadDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  if (d) return new Date(Date.UTC(y, m - 1, d));
  return new Date(Date.UTC(y, m, 0));
}

const mm = (m: number) => String(m).padStart(2, "0");

function dateOptions(roadDate: string, today: Date): Array<{ label: string | null; date: Date }> {
  if (!/^\d{4}$/.test(roadDate)) return [{ label: null, date: parseRoadDate(roadDate) }];
  const y = Number(roadDate);
  const young = (m: number) => isYoungerThan(parseRoadDate(`${y}-${mm(m)}`), MAX_AGE_YEARS_FOR_AUTHORIZED, today);
  const flip = [...Array(12).keys()].map((i) => i + 1).find((m) => young(m));
  if (flip === undefined) return [{ label: null, date: parseRoadDate(`${y}-12`) }]; // whole year is old enough
  if (flip === 1) return [{ label: null, date: parseRoadDate(`${y}-01`) }]; // whole year is young
  return [
    { label: `עלה לכביש עד ${mm(flip - 1)}/${y} (כולל)`, date: parseRoadDate(`${y}-${mm(flip - 1)}`) },
    { label: `עלה לכביש מ-${mm(flip)}/${y} ואילך`, date: parseRoadDate(`${y}-${mm(flip)}`) },
  ];
}

function kmOptions(km: number | undefined): Array<{ label: string | null; km: number }> {
  if (typeof km === "number") return [{ label: null, km }];
  const limit = MAX_KM_FOR_AUTHORIZED.toLocaleString("en-US");
  return [
    { label: `נסע פחות מ-${limit} ק"מ`, km: MAX_KM_FOR_AUTHORIZED - 1 },
    { label: `נסע ${limit} ק"מ או יותר`, km: MAX_KM_FOR_AUTHORIZED },
  ];
}

export function routeWithUnknowns(
  i: RouteInput,
  coverage: CoverageEntry[],
  today: Date = new Date(),
  distanceKm?: DistanceFn,
): RouteResult {
  const dates = dateOptions(i.road_date, today);
  // When the answer already splits by date, do not also split by km: that reads as a confusing list of
  // combinations. Assume the high-km side (the only one that can change the outcome) and add one note.
  const kmUnknown = typeof i.odometer_km !== "number";
  const splitByDateOnly = kmUnknown && dates.length > 1;
  const kms = splitByDateOnly ? [{ label: null, km: MAX_KM_FOR_AUTHORIZED }] : kmOptions(i.odometer_km);

  const all: Scenario[] = [];
  for (const d of dates) {
    for (const k of kms) {
      const garage = decideGarage(
        { make: i.make, powertrain: i.powertrain, roadDate: d.date, odometerKm: k.km },
        i.job_kind,
        today,
      );
      const base = decideTransport(garage, i.customer_city, coverage, distanceKm);
      const kind = i.deal_name ? dealKind(i.deal_name) : null;
      const adj = applyDeal(garage, base, kind, i.visit, kind ? replacementType(i.deal_name, i.deal_subtype) : null);
      all.push({ conditions: [d.label, k.label].filter((x): x is string => !!x), ...adj });
    }
  }

  const key = (s: Scenario) => `${s.garage.target}|${s.transport.provider}`;
  const outcomes = new Set(all.map(key));
  if (outcomes.size === 1) {
    const irrelevant = [
      ...(dates.length > 1 || /^\d{4}$/.test(i.road_date) ? ["חודש העלייה לכביש"] : []),
      ...(typeof i.odometer_km !== "number" ? ["הקילומטראז'"] : []),
    ];
    // Prefer the scenario with the most reasons for the explanation
    const best = all.reduce((a, b) => (b.garage.reasons.length > a.garage.reasons.length ? b : a));
    return { conditional: false, garage: best.garage, transport: best.transport, unknown_but_irrelevant: irrelevant };
  }

  // Merge scenarios that lead to the same outcome
  const merged = new Map<string, Scenario & { alternatives: string[][] }>();
  for (const s of all) {
    const k = key(s);
    if (!merged.has(k)) merged.set(k, { ...s, alternatives: [] });
    merged.get(k)!.alternatives.push(s.conditions);
  }
  const limit = MAX_KM_FOR_AUTHORIZED.toLocaleString("en-US");
  return {
    conditional: true,
    ...(splitByDateOnly ? { note: `רכב שנסע פחות מ-${limit} ק"מ נכנס תמיד למורשה` } : {}),
    scenarios: [...merged.values()].map((m) => ({
      // "A וגם B" for each combination; combinations joined with "או"
      conditions: m.alternatives.map((c) => c.join(" וגם ")),
      garage: m.garage,
      transport: m.transport,
    })),
  };
}
