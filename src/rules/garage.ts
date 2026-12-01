import { isOwnBrand } from "./brands.ts";
import type { GarageDecision, JobKind, Vehicle } from "./types.ts";

export const MAX_AGE_YEARS_FOR_AUTHORIZED = 3;
export const MAX_KM_FOR_AUTHORIZED = 100_000;

/** True while the car is less than `years` years from its road date. */
export function isYoungerThan(roadDate: Date, years: number, today: Date): boolean {
  const limit = new Date(roadDate);
  limit.setFullYear(limit.getFullYear() + years);
  return today < limit;
}

/**
 * Decide whether a car goes to the authorized garage, or can go to a Solo or general garage.
 * Every rule that sends the car to the authorized garage is collected,
 * so the rep sees all the reasons, not just the first one.
 */
export function decideGarage(vehicle: Vehicle, job: JobKind, today: Date = new Date()): GarageDecision {
  const reasons: string[] = [];

  if (isOwnBrand(vehicle.make)) {
    reasons.push(`${vehicle.make} הוא מותג שלנו`);
  }
  if (vehicle.powertrain === "ev") {
    reasons.push("רכב חשמלי");
  }
  if ((vehicle.powertrain === "hybrid" || vehicle.powertrain === "plugin") && job === "hybrid_system") {
    reasons.push("תקלה במערכת ההיברידית");
  }
  // Warranty (age / km) matters only for "other" faults: brakes and periodic service of a non-brand car
  // may go to Solo or a general garage even while the car is under warranty.
  if (job !== "brakes_or_service") {
    if (isYoungerThan(vehicle.roadDate, MAX_AGE_YEARS_FOR_AUTHORIZED, today)) {
      reasons.push(`פחות מ-${MAX_AGE_YEARS_FOR_AUTHORIZED} שנים על הכביש (באחריות)`);
    }
    if (vehicle.odometerKm < MAX_KM_FOR_AUTHORIZED) {
      reasons.push(`פחות מ-${MAX_KM_FOR_AUTHORIZED.toLocaleString("en-US")} ק"מ (באחריות)`);
    }
  }

  if (reasons.length > 0) return { target: "authorized", reasons };

  return {
    target: "non_authorized",
    reasons: [
      job === "brakes_or_service"
        ? "בלמים או טיפול: אפשר סולו או מוסך כללי, גם כשהרכב באחריות"
        : `${MAX_AGE_YEARS_FOR_AUTHORIZED} שנים ומעלה על הכביש וגם ${MAX_KM_FOR_AUTHORIZED.toLocaleString("en-US")} ק"מ ומעלה`,
    ],
    options: ["מוסך סולו", "מוסך כללי (לא מורשה ולא סולו)"],
  };
}
