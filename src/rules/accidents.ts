/**
 * Which accident-garage list to use (גיליון "תאונות"):
 * - third party at fault AND the customer has at least one detail of the third party -> the company's accident centers
 * - customer at fault, self damage (hit a pole), or third party at fault but no details -> the self-damage list
 * - heavy damage / suspected total loss -> the heavy-damage list
 * The model only states the facts; the list comes from here.
 */

export type AtFault = "third_party" | "customer" | "self_damage";

import { dealKind, isSelfManaged } from "./deals.ts";
import { towOrders, type TowOrder } from "./towing.ts";

export interface AccidentInput {
  at_fault: AtFault;
  deal_name?: string; // dry deals have their own accident flow
  drivable?: boolean; // can the car keep driving after the accident
  accident_time?: string; // HH:MM, when the car is not drivable (replacement car pickup depends on it)
  driver_hospitalized?: boolean; // the driver was taken to hospital and someone else is reporting
  key_with_caller?: boolean; // only with driver_hospitalized: is the car key with the person calling?
  third_party_details?: boolean; // at least ONE detail of the third party (name, phone, plate or insurer); only for third_party
  suspected_total_loss?: boolean;
}

// Section names as written by scripts/extract_directory.py
export const SECTION_COMPANY = "מוסכי החברה: צד ג' אשם ויש פרטי צד ג'";
export const SECTION_SELF = "נזק עצמי, לקוח אשם, או צד ג' אשם בלי פרטי צד ג'";
export const SECTION_HEAVY = "נזק כבד - חשד לטוטאל לוס";
export const ACCIDENT_SOURCE = "מוסכי תאונות";

type DryFlow = { transport_assignment: string; replacement: string; replacement_branch: string; steps: string[] };

export interface AccidentDecision {
  needs?: string; // a question to ask the rep before deciding
  list?: string;
  reason?: string;
  search?: { source: string; section: string };
  check?: string; // what the rep must still match in the rows
  self_managed?: string; // the deal gives nothing for accidents
  hospital_flow?: string[]; // driver in hospital, someone else reporting
  /** Extra steps for dry deals (no transport services, but a replacement car is due after an accident). */
  dry_flow?: DryFlow;
  tow_orders?: TowOrder[]; // car not drivable: the two orders to open
}

/**
 * Dry deal + accident: the garage follows the normal accident rule. The rep books transport as a branch driver
 * (even though dry deals have no transport) so the branch prepares a replacement car.
 * Drivable: the customer brings the car himself on the booked date and walks to the branch for the replacement.
 */
export const BRANCH_CLOSE = "17:00"; // all branches hand out replacement cars until this time

export function dryAccidentFlow(drivable: boolean | undefined, accidentTime?: string): DryFlow {
  const branch = "הסניף הקרוב למוסך שנבחר";
  if (drivable === false) {
    const late = accidentTime ? accidentTime >= BRANCH_CLOSE : undefined;
    const pickup =
      late === true
        ? `התאונה אחרי ${BRANCH_CLOSE}: הלקוח מגיע מחר לסניף, בשעות הפעילות, לקחת רכב חלופי`
        : late === false
          ? `הלקוח צריך להגיע לסניף עד ${BRANCH_CLOSE} היום לקחת רכב חלופי`
          : `הלקוח מגיע לסניף לקחת רכב חלופי עד ${BRANCH_CLOSE}. אם התאונה אחרי ${BRANCH_CLOSE}: מחר, בשעות הפעילות`;
    return {
      transport_assignment: "שתי הזמנות: שינוע גרירה לחברת הגרירה, ושינוע נהג סניף לסניף שמספק את החלופי",
      replacement: "מגיע רכב חלופי",
      replacement_branch: branch,
      steps: ["גוררים את הרכב למוסך המתאים", pickup],
    };
  }
  return {
    transport_assignment: "לשבץ על נהג סניף, כדי שהסניף יידע להכין רכב חלופי (למרות שאין שירותי שינוע)",
    replacement: "מגיע רכב חלופי",
    replacement_branch: branch,
    steps: [
      "לתאם ללקוח כניסה עצמאית למוסך בתאריך פנוי, ולשבץ גם את הסניף",
      "ביום שנקבע, מ-08:00 (בלי שעה מסוימת), הלקוח מביא את הרכב למוסך",
      "משם הלקוח מגיע בעצמו לסניף ולוקח רכב חלופי",
    ],
  };
}

export function decideAccident(i: AccidentInput): AccidentDecision {
  const kind = i.deal_name ? dealKind(i.deal_name) : null;
  if (isSelfManaged(kind)) return { self_managed: "ללא אחזקה: לא מגיע ללקוח כלום בתאונות. הוא מתנהל עצמאית" };
  const d = decideAccidentList(i);
  if (i.driver_hospitalized) return hospitalCase(i, d, kind);
  if (d.list && kind === "dry") d.dry_flow = dryAccidentFlow(i.drivable, i.accident_time);
  if (d.list && i.drivable === false) d.tow_orders = towOrders(kind, { context: "accident" });
  return d;
}

/**
 * The driver was taken to hospital and a friend / someone on his behalf calls:
 * the caller gives a preliminary report and signs the damage report, then the car is towed (key with the caller)
 * with NO replacement car. When the driver recovers and calls, the report is updated to his version and he signs;
 * only then a replacement car. If the key is with the driver: consult a manager.
 */
function hospitalCase(i: AccidentInput, d: AccidentDecision, kind: ReturnType<typeof dealKind>): AccidentDecision {
  if (i.key_with_caller === undefined) {
    return { needs: "אצל מי מפתח הרכב: אצל מי שמתקשר, או אצל הנהג שפונה לבית החולים?" };
  }
  if (!i.key_with_caller) {
    return {
      hospital_flow: [
        "לקחת דיווח ראשוני ממי שמתקשר",
        "המפתח אצל הנהג שפונה: להתייעץ עם מנהל מה לעשות",
        "לא לספק רכב חלופי עד שהנהג עצמו מתקשר ומדווח",
      ],
    };
  }
  if (!d.list) return d; // still need who is at fault / third-party details to pick the garage
  const tow = towOrders(kind, { context: "accident" }).filter((o) => o.type === "שינוע גרירה");
  return {
    ...d,
    dry_flow: undefined,
    tow_orders: tow, // tow only: no branch-driver order for a replacement car yet
    hospital_flow: [
      "לקחת דיווח ראשוני ממי שמתקשר, והוא חותם על דוח הנזק",
      "אחרי החתימה: להוציא גרירה לרכב, למוסך מהרשימה, בלי רכב חלופי",
      "כשהנהג מתאושש ומתקשר: לעדכן את הדיווח לפי הגרסה שלו ולהחתים אותו",
      "רק אחרי שהנהג חתם: אפשר להוציא לו רכב חלופי (הזמנת נהג סניף לסניף)",
    ],
  };
}

function decideAccidentList(i: AccidentInput): AccidentDecision {
  if (i.suspected_total_loss) {
    return {
      list: SECTION_HEAVY,
      reason: "נזק כבד, חשד לטוטאל לוס",
      search: { source: ACCIDENT_SOURCE, section: SECTION_HEAVY },
      check: "לפי האזור של הלקוח",
    };
  }
  if (i.at_fault === "third_party" && i.third_party_details === undefined) {
    return { needs: "יש ללקוח לפחות פרט אחד על צד ג'? (שם, טלפון, מספר רכב או חברת ביטוח)" };
  }
  if (i.at_fault === "third_party" && i.third_party_details) {
    return {
      list: SECTION_COMPANY,
      reason: "צד ג' אשם ויש לפחות פרט אחד שלו",
      search: { source: ACCIDENT_SOURCE, section: SECTION_COMPANY },
      check: "לפי הסניף המשויך של הלקוח",
    };
  }
  const reason =
    i.at_fault === "third_party" ? "צד ג' אשם, אבל אין פרטים שלו" : i.at_fault === "customer" ? "הלקוח אשם" : "נזק עצמי";
  return {
    list: SECTION_SELF,
    reason,
    search: { source: ACCIDENT_SOURCE, section: SECTION_SELF },
    check: "לפי הסניף המשויך, סוג הנזק (טיב נזק), והאם מותר להכניס בגרירה",
  };
}
