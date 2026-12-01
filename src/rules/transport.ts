import { normalize } from "./brands.ts";
import type { CoverageEntry, GarageDecision, TransportDecision } from "./types.ts";

/** Road distance in km between two places, or null if unknown. Injected so we can plug in a maps API later. */
export type DistanceFn = (from: string, to: string) => number | null;

const BRANCH_DRIVER = "שינוע נהג של הסניף";
/** Solo transports only to Solo garages. A general garage moves the car by its own terms (שינועים column). */
const GENERAL_NOTE = "במוסך כללי: השינוע לפי תנאי המוסך, ואם הוא לא משנע, נהג סניף";

/**
 * Prefer Solo transport (to take load off the branches) when the car may go to Solo
 * and the customer's location is in Solo's coverage. Otherwise, branch driver driver.
 *
 * Both blocks of the coverage sheet are places Solo covers
 * (block 2 = smaller settlements around the main cities).
 */
export function decideTransport(
  garage: GarageDecision,
  customerCity: string,
  coverage: CoverageEntry[],
  distanceKm?: DistanceFn,
): TransportDecision {
  if (garage.target !== "non_authorized") {
    return {
      provider: "branch_driver",
      needsConfirmation: false,
      reasons: ["מורשה: שינוע נהג של הסניף"],
    };
  }

  const city = normalize(customerCity);
  const covered = coverage.filter((e) => e.names.length > 0);

  const exact = covered.find((e) => e.names.some((n) => normalize(n) === city));
  if (exact) {
    return {
      provider: "solo",
      needsConfirmation: false,
      reasons: [`${customerCity} באזור השינוע של סולו`, GENERAL_NOTE],
    };
  }

  const radiusEntries = covered.filter((e) => e.radiusKm !== null);
  if (distanceKm) {
    for (const e of radiusEntries) {
      for (const center of e.names) {
        const d = distanceKm(customerCity, center);
        if (d !== null && d <= (e.radiusKm as number)) {
          return {
            provider: "solo",
            needsConfirmation: false,
            reasons: [`${customerCity} ${d} ק"מ מ${center}: בתוך האזור של סולו`, GENERAL_NOTE],
          };
        }
      }
    }
  }

  if (!distanceKm) {
    const centers = [...new Set(radiusEntries.flatMap((e) => e.names))].join(", ");
    return {
      provider: "branch_driver",
      needsConfirmation: true,
      reasons: [
        `${customerCity} לא ברשימת הערים של סולו`,
        `אם עד 10 ק"מ מאחת מהערים האלה, שינוע סולו: ${centers}. אחרת, ${BRANCH_DRIVER}.`,
        GENERAL_NOTE,
      ],
    };
  }

  return {
    provider: "branch_driver",
    needsConfirmation: false,
    reasons: [`${customerCity} מחוץ לאזור של סולו: ${BRANCH_DRIVER}`, GENERAL_NOTE],
  };
}
