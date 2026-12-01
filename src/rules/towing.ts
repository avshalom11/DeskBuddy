import type { DealKind } from "./deals.ts";

/**
 * Whenever a car is towed, the rep opens TWO orders:
 * 1. tow transport -> the towing company (our supplier: בלו פרימיום, arrives within 3 hours of the order),
 *    then fills the landing page (דף נחיתה) sent to Blue
 * 2. branch driver transport -> the branch, which delivers the replacement car (wet / rental)
 *    or prepares it for the customer to pick up (dry)
 *
 * Landing page, garage-area field:
 * - fault, until 16:30: "ללא" -> the form goes to the coordinators, who arrange the tow with the garage
 * - fault, after 16:30: "אחר"
 * (the call center works 06:00-23:30 at most, so there is no night case)
 * - accident: the garage chosen from the accidents sheet
 */
export interface TowOrder {
  type: string;
  goes_to: string;
  landing_page?: string;
}

export const TOW_SUPPLIER = "בלו פרימיום";
export const TOW_ARRIVAL = "מגיעים תוך עד 3 שעות מרגע ההזמנה";
export const COORDINATORS_UNTIL = "16:30";

/** HH:MM in Israel time, for "now". */
export function israelTime(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

export function landingPageGarageField(time: string): string {
  return time <= COORDINATORS_UNTIL
    ? `בדף הנחיתה, באזור המוסך: "ללא". הטופס יגיע למתאמות, והן יתאמו את הגרירה מול המוסך (עד ${COORDINATORS_UNTIL})`
    : `בדף הנחיתה, באזור המוסך: "אחר" (אחרי ${COORDINATORS_UNTIL})`;
}

export function towOrders(
  kind: DealKind | null,
  opts: { context?: "fault" | "accident" | "lost_key"; time?: string; destination?: string } = {},
): TowOrder[] {
  const branch =
    kind === "dry"
      ? "לסניף שמספק את הרכב החלופי (הלקוח אוסף אותו)"
      : kind === "wet" || kind === "rental"
        ? "לסניף שמשנע את הרכב החלופי ללקוח"
        : "לסניף: ברטוב או השכרה הוא משנע את החלופי ללקוח, ביבש הוא מספק אותו והלקוח אוסף";
  const landing =
    opts.context === "lost_key"
      ? `בדף הנחיתה: היעד הוא ${opts.destination ?? "ספק המפתחות"}`
      : opts.context === "accident"
      ? "בדף הנחיתה: המוסך שנבחר מגיליון התאונות"
      : opts.time
        ? landingPageGarageField(opts.time)
        : `בדף הנחיתה, באזור המוסך: "ללא" עד ${COORDINATORS_UNTIL}, "אחר" אחרי ${COORDINATORS_UNTIL}`;
  return [
    { type: "שינוע גרירה", goes_to: `לחברת הגרירה ${TOW_SUPPLIER} (${TOW_ARRIVAL})`, landing_page: landing },
    { type: "שינוע נהג סניף", goes_to: branch },
  ];
}
