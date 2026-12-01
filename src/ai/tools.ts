import { searchDirectory, type DirectoryEntry, type SearchInput } from "../data/directory.ts";
import { decideAccident, type AccidentInput } from "../rules/accidents.ts";
import { damageReport } from "../rules/damageReport.ts";
import { theftProcedure, type TheftStage } from "../rules/theft.ts";
import { FORMS, getForm } from "../rules/forms.ts";
import { rongad, type RongadService } from "../rules/rongad.ts";
import { multimedia } from "../rules/multimedia.ts";
import { appConnection } from "../rules/apps.ts";
import { warningLights } from "../rules/warningLights.ts";
import { serviceOverdue, type OverdueInput } from "../rules/serviceOverdue.ts";
import { employeeCars, type EmployeeCarsInput } from "../rules/employeeCars.ts";
import { testDriveInspector, type TestDriveInput } from "../rules/testDrive.ts";
import type { PrivateContacts } from "../rules/contacts.ts";
import { lostKey } from "../rules/lostKey.ts";
import { tires, type TireInput } from "../rules/tires.ts";
import { cardStatus, type CardWhere, dealEntitlements, ENTITLEMENT_TOPICS } from "../rules/deals.ts";
import { FAULTS, decideFault, type FaultEstimate } from "../rules/faults.ts";
import { israelTime } from "../rules/towing.ts";
import { SERVICES, SERVICE_GUIDE, serviceVan, type Fleet } from "../rules/serviceVans.ts";
import { parseRoadDate, routeWithUnknowns, type RouteInput } from "../rules/scenarios.ts";
import type { DistanceFn } from "../rules/transport.ts";
import type { CoverageEntry } from "../rules/types.ts";

/** Tool definitions sent to Claude. Descriptions are in English for the model; answers to the rep are in Hebrew. */
const FAULT_IDS = [...FAULTS.map((f) => f.id), "unknown"];
const FAULT_GUIDE = FAULTS.map((f) => `${f.id}: ${f.hint}`).join("\n");

export function searchTool(directory: DirectoryEntry[]) {
  return {
    name: "search_data",
    description:
      "Search the company operations directory (garages, tyre shops, alignment, accident garages, branches, " +
      "technical department contacts, service vans, client on-site branches, suppliers, test stations, client procedures). " +
      "Returns matching rows as text. Use source to search one list; an empty query with a source returns the whole list. " +
      "Use short keywords (brand, city, name). If few results, retry with another spelling (ניסן/ניסאן, קרית/קריית, ק.שמונה).",
    input_schema: {
      type: "object",
      properties: {
        source: { type: "string", enum: directory.map((d) => d.id), description: "Which list to search. Omit to search all." },
        section: { type: "string", description: "Keep only rows of this section (classify_accident returns it)." },
        query: { type: "string", description: "Keywords, space separated. Can be empty when source is given." },
        limit: { type: "integer", minimum: 1, maximum: 80, description: "Max rows to return (default 50)." },
      },
      required: [],
    },
  };
}

/** All tools for one assistant. The search tool is added only when directory data is available. */
export function buildTools(directory: DirectoryEntry[] = []) {
  return directory.length ? [...TOOLS, searchTool(directory)] : [...TOOLS];
}

export const TOOLS = [
  {
    name: "tires",
    description:
      "Tyre complaints. Wet/rental: tyre shop in the customer's area (check his tyre size first), transport only by " +
      "availability, flat tyre -> technician first. Dry: only if 'מרכיב צמיגים' is ticked on the vehicle card, and only wear. " +
      "Returns steps and the order fields (transport type and supplier).",
    input_schema: {
      type: "object",
      properties: {
        deal_name: { type: "string" },
        flat: { type: "boolean", description: "A puncture right now." },
        wants_transport: { type: "boolean", description: "The customer asks us to move the car." },
        tire_component_checked: { type: "boolean", description: "Dry deals: is 'מרכיב צמיגים' ticked on the vehicle card? Omit if unknown." },
        cause: { type: "string", enum: ["wear", "damage"], description: "Dry deals: worn tyres or damage. Omit if unknown." },
        client_company: { type: "string", description: "The leasing client (company) if known: some get upgraded tyres." },
        saturday: { type: "boolean", description: "Saturday (שבת): only damage, Saturday shops list. Omit to use today's date." },
      },
      required: [],
    },
  },
  {
    name: "lost_key",
    description:
      "Lost car key. Returns the damage report to fill first (no third party), the key supplier (אבי מנעולים) and the steps: " +
      "with a spare key he comes to duplicate it; without one he checks on-site cylinder duplication, otherwise the car goes to him.",
    input_schema: {
      type: "object",
      properties: {
        has_spare: { type: "boolean", description: "Does the customer have a spare key? Omit if unknown." },
        deal_name: { type: "string" },
      },
      required: [],
    },
  },
  {
    name: "employee_cars",
    description:
      "Company employee cars and demo cars: parent-company admin / parent-company self-employed union (חברת האם מנהלה / איחוד עוסקים) and demo cars, or branch-company employees. " +
      "Returns where to service / repair (accidents only at company-owned centres), who handles a replacement car, and how to order a tow (Blue Premium by phone).",
    input_schema: {
      type: "object",
      properties: {
        group: { type: "string", enum: ["parent", "demo", "branches"], description: "parent = parent-company admin or self-employed union employee (two employee types, same rules); demo = demo car; branches = branch-company employee. Different rules: ask if unclear." },
        topic: { type: "string", enum: ["service", "repair", "fault", "accident", "tow"] },
        disabled: { type: "boolean", description: "The car cannot be driven. Omit if unknown." },
      },
      required: [],
    },
  },
  {
    name: "test_drive_inspector",
    description:
      "Calling an inspector (מפקח) for a test drive by a safety officer. Returns the 8 mandatory steps: approval, a separate order, " +
      "the activity order fields, WhatsApp to the region's inspector, email to the region's technical person (with who must be in CC), and what to tell the customer.",
    input_schema: {
      type: "object",
      properties: {
        shift: { type: "string", enum: ["day", "evening"], description: "Only if the rep says so; otherwise the current time decides (evening from 17:00)." },
        car_number: { type: "string" },
        deal_name: { type: "string" },
      },
      required: [],
    },
  },
  {
    name: "service_overdue",
    description:
      "Service overdue (חריגה מטיפול), wet and rental deals only: 1,500 km or more past the due service. " +
      "Returns the exception form to fill on the damage report (with the text filled in), the scheduling on the operations team, " +
      "the note to write, and what to tell a customer who refuses to sign.",
    input_schema: {
      type: "object",
      properties: {
        deal_name: { type: "string" },
        due_km: { type: "number", description: "The service the car was due for, e.g. 15000." },
        current_km: { type: "number", description: "Odometer now." },
        signed: { type: "boolean", description: "Did the customer sign? Omit if not known yet." },
      },
      required: [],
    },
  },
  {
    name: "warning_light",
    description:
      "What a dashboard warning light means and what the owner's manual tells the driver, plus lights specific to the brand. " +
      "Summarised from public manuals, not company procedure: urgency still comes from classify_fault.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "The rep's description of the light (shape, colour, name)." },
        brand: { type: "string", description: "Car brand / model if known." },
        electric: { type: "boolean", description: "Electric or hybrid car, if known." },
      },
      required: [],
    },
  },
  {
    name: "app_connection",
    description:
      "Connecting the customer to the car's app (Xpeng, Tesla, Seres, BYD, Geely, Zeekr, Lynk & Co; Changan, Chery). " +
      "Returns the forms to fill, where to send them and the expected connection time in business days. " +
      "Pass start_date (YYYY-MM-DD) to get the expected date.",
    input_schema: {
      type: "object",
      properties: {
        brand: { type: "string" },
        start_date: { type: "string", description: "Date the forms were received (Geely: the date the customer approved the link). Omit if unknown." },
      },
      required: ["brand"],
    },
  },
  {
    name: "multimedia",
    description:
      "Multimedia / screen / radio fault. Was it installed by an external supplier (see the vehicle card)? " +
      "Yes -> order or contact that supplier. No -> authorized garage, whatever the car's age or km. " +
      "Use this instead of route_vehicle for multimedia.",
    input_schema: {
      type: "object",
      properties: {
        external_install: { type: "boolean", description: "Vehicle card shows an installation by an external supplier. Omit if unknown." },
        deal_name: { type: "string" },
      },
      required: [],
    },
  },
  {
    name: "rongad",
    description:
      "Supplier Rongad. service=van: radar warning light without body damage, driver-assist sensors, reverse sensors, " +
      "original reverse cameras (van to the customer's home within 72 hours, Be'er Sheva and north, not Eilat). " +
      "service=garage: electrical faults in Skoda / Seat, key coding (car goes to their garage in Rishon LeZion). " +
      "For a lost key or key duplication use lost_key instead. " +
      "Returns how to order by deal.",
    input_schema: {
      type: "object",
      properties: {
        service: { type: "string", enum: ["van", "garage"] },
        deal_name: { type: "string" },
        customer_city: { type: "string" },
      },
      required: ["service"],
    },
  },
  {
    name: "get_form",
    description: "Hand the rep a blank form when he asks for it (the file / the form / the Word). Returns the file to offer.",
    input_schema: {
      type: "object",
      properties: { form: { type: "string", enum: Object.keys(FORMS) } },
      required: ["form"],
    },
  },
  {
    name: "theft_procedure",
    description:
      "Stolen car procedure. stage=report when the customer first reports the theft; stage=police_forms_received when he " +
      "sends the police forms. Returns the steps, who gets the email, and the replacement-car rule (never without a security officer's approval).",
    input_schema: {
      type: "object",
      properties: {
        stage: { type: "string", enum: ["report", "police_forms_received"] },
        deal_name: { type: "string" },
      },
      required: [],
    },
  },
  {
    name: "damage_report_checklist",
    description:
      "The damage report (דוח נזק) for an accident: everything to collect from the customer, and what to do after " +
      "(send for signature, then order the garage and the branch). Call it for every accident, after classify_accident.",
    input_schema: {
      type: "object",
      properties: {
        deal_name: { type: "string" },
        third_party: { type: "boolean", description: "Is there another vehicle involved? false = self damage. Omit if unknown." },
      },
      required: [],
    },
  },
  {
    name: "service_van",
    description:
      "Whether a service van (ניידת שירות) can come for this need, and how fast. Pass the service id and the deal name if known. " +
      "Never answer it yourself.\n\nService ids:\n" + SERVICE_GUIDE,
    input_schema: {
      type: "object",
      properties: {
        service_id: { type: "string", enum: [...SERVICES.map((s) => s.id), "unknown"] },
        deal_name: { type: "string" },
        fleet: { type: "string", enum: ["single", "company"], description: "winter_check only: one car of a private person, or a big company with several cars. Omit if unknown." },
      },
      required: ["service_id"],
    },
  },
  {
    name: "deal_entitlements",
    description:
      "What the customer is entitled to by deal type (transport, service van, insurance, licensing fee, test, maintenance, " +
      "faults). Pass the deal name as the rep wrote it. Dry deals vary: the result includes how to check נספח א' in the system. " +
      "Never answer entitlements yourself.",
    input_schema: {
      type: "object",
      properties: {
        deal_name: { type: "string" },
        topic: { type: "string", enum: ENTITLEMENT_TOPICS, description: "One topic only, if the rep asked about one." },
        deal_subtype: { type: "string", enum: ["k2k", "end_of_day"], description: "Wet deals: K2K or end of day, if known." },
      },
      required: ["deal_name"],
    },
  },
  {
    name: "vehicle_card_status",
    description:
      "What to do when the vehicle card shows a warning colour: the whole window opens yellow (sold car, after-sale), " +
      "or a red alert pops up when opening it (the parent company's car). Yellow highlights or pink text inside a normally opened card are normal: pass where=inside_card.",
    input_schema: {
      type: "object",
      properties: {
        color: { type: "string", description: "צהוב / אדום / ורוד" },
        where: { type: "string", enum: ["whole_window", "alert_on_open", "inside_card"], description: "Whole window coloured, an alert on opening, or only some lines inside an open card. Omit if unknown." },
        message: { type: "string" },
      },
      required: ["color"],
    },
  },
  {
    name: "classify_accident",
    description:
      "For any accident: decide which accident-garage list applies. Third party at fault with at least one detail -> company " +
      "accident centers; customer at fault, self damage, or third party at fault without details -> the self-damage list; " +
      "suspected total loss -> heavy-damage list. Returns the list and the search_data source+section to use. " +
      "If who is at fault is unknown, ask the rep first. Never pick the accident list yourself.",
    input_schema: {
      type: "object",
      properties: {
        at_fault: {
          type: "string",
          enum: ["third_party", "customer", "self_damage"],
          description: "third_party = the other driver is at fault; customer = our customer is at fault; self_damage = no other vehicle (pole, wall).",
        },
        third_party_details: { type: "boolean", description: "Only for third_party: does the customer have at least ONE detail of the other side (name, phone, plate or insurer)? One is enough. Omit if unknown." },
        suspected_total_loss: { type: "boolean", description: "True only if the rep says the damage is very heavy / possible total loss." },
        deal_name: { type: "string", description: "The deal name if known. Dry deals get extra steps (branch-driver assignment, replacement car)." },
        drivable: { type: "boolean", description: "Can the car keep driving after the accident? Omit if unknown." },
        driver_hospitalized: { type: "boolean", description: "True if the driver was taken to hospital and someone else (a friend, someone on his behalf) is reporting." },
        key_with_caller: { type: "boolean", description: "Only with driver_hospitalized: is the car key with the person calling? Omit if unknown." },
        accident_time: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "HH:MM when it happened, if the car is not drivable and the time is known (use now if it just happened)." },
      },
      required: ["at_fault"],
    },
  },
  {
    name: "classify_fault",
    description:
      "Classify a fault: urgent-and-tow, urgent-and-drive, exception (חריגה: book within a week or two), or by availability. " +
      "The list approved by the technical department decides. Pick the fault_id that matches the symptoms. If two ids differ by a " +
      "detail you do not know yet (speed, colour of the light, which seat, summer or not), ask the rep first. " +
      "If nothing matches (unknown), or the id has no category, pass estimate: your own classification from what you know. " +
      "An estimate never overrides the list.\n\nFault ids:\n" + FAULT_GUIDE,
    input_schema: {
      type: "object",
      properties: {
        fault_id: { type: "string", enum: FAULT_IDS },
        deal_name: { type: "string", description: "The deal name if known: when the car is towed, it decides where the second order goes." },
        time: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "HH:MM of the tow order, only if not now. Omit for now." },
        estimate: {
          type: "object",
          description: "Only for unknown / undefined faults: your classification. tow_urgent if driving is unsafe or impossible; drive_urgent if it must be fixed now but can drive; exception if it bothers the customer and should not wait for availability; scheduled otherwise.",
          properties: {
            category: { type: "string", enum: ["tow_urgent", "drive_urgent", "exception", "scheduled"] },
            window: { type: "string", enum: ["within_week", "within_two_weeks"], description: "exception only" },
            reason: { type: "string", description: "One short Hebrew line: why." },
          },
          required: ["category"],
        },
      },
      required: ["fault_id"],
    },
  },
  {
    name: "route_vehicle",
    description:
      "Decide whether a vehicle must go to the authorized dealer, or may go to a non-authorized garage (a Solo garage " +
      "or a general garage), and who transports it (Solo for Solo garages, or the branch's branch driver). " +
      "Always call this instead of deciding routing yourself. " +
      "Returns the decision plus Hebrew reasons to show the representative. If the road month or the odometer is unknown, " +
      "it returns conditional scenarios (conditional=true) instead of one answer. Ask only for make, powertrain, year and city if missing.",
    input_schema: {
      type: "object",
      properties: {
        make: { type: "string", description: "Vehicle manufacturer as the rep wrote it, e.g. 'רנו', 'סיטרואן', 'Toyota'." },
        powertrain: {
          type: "string",
          enum: ["ice", "hybrid", "plugin", "ev"],
          description: "ice = petrol/diesel only, hybrid = regular hybrid, plugin = plug-in hybrid, ev = fully electric.",
        },
        road_date: {
          type: "string",
          pattern: "^\\d{4}(-\\d{2}(-\\d{2})?)?$",
          description:
            "Date the car went on the road (vehicle license). YYYY-MM-DD, YYYY-MM, or just YYYY when the rep does not know the month: " +
            "the tool then returns conditional answers by month. Do not ask for the month.",
        },
        odometer_km: {
          type: "integer",
          minimum: 0,
          description: "Current odometer reading in km. Omit if the rep does not know it: the tool then returns conditional answers.",
        },
        job_kind: {
          type: "string",
          enum: ["brakes_or_service", "hybrid_system", "other"],
          description:
            "Infer this yourself, never ask. brakes_or_service = brakes (pads, discs, noise, vibration) or a periodic service. " +
            "hybrid_system = clearly involves the hybrid/electric drive system. other = any other fault.",
        },
        customer_city: { type: "string", description: "City or settlement where the car is now, in Hebrew." },
        deal_name: { type: "string", description: "The deal name as the rep wrote it (תפעולי רטוב, השכרה, תפעולי יבש...). Pass it whenever known: dry deals have no transport, K2K and rental only branch transport." },
        deal_subtype: { type: "string", enum: ["k2k", "end_of_day"], description: "Wet deals: K2K (מפתח תמורת מפתח) or end of day (סוף יום), if the rep said so." },
        visit: { type: "string", enum: ["maintenance", "fault"], description: "maintenance = periodic service; fault = anything broken. Infer it, do not ask." },
      },
      required: ["make", "powertrain", "road_date", "job_kind", "customer_city"],
    },
  },
];

export type RouteVehicleInput = RouteInput;
export { parseRoadDate };

export interface ToolContext {
  coverage: CoverageEntry[];
  directory?: DirectoryEntry[];
  distanceKm?: DistanceFn;
  today?: Date;
  contacts?: PrivateContacts; // real names and phones from data/raw (never in git, never on the page)
  realNames?: Record<string, string>; // generic -> real company names, from data/raw (never in git)
}

export function runTool(name: string, input: unknown, ctx: ToolContext): string {
  if (name === "search_data") {
    return JSON.stringify(searchDirectory(ctx.directory ?? [], input as SearchInput));
  }
  if (name === "tires") {
    const i = input as TireInput;
    const today = ctx.today ?? new Date();
    const isSat = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", weekday: "short" }).format(today) === "Sat";
    return JSON.stringify(tires({ ...i, saturday: i.saturday ?? isSat }, ctx.contacts));
  }
  if (name === "lost_key") {
    return JSON.stringify(lostKey(input as { has_spare?: boolean; deal_name?: string }));
  }
  if (name === "employee_cars") {
    const i = input as EmployeeCarsInput;
    return JSON.stringify(employeeCars({ ...i, time: i.time ?? israelTime(ctx.today ?? new Date()) }, ctx.contacts));
  }
  if (name === "test_drive_inspector") {
    const i = input as TestDriveInput;
    return JSON.stringify(testDriveInspector({ ...i, time: i.time ?? israelTime(ctx.today ?? new Date()) }, ctx.contacts));
  }
  if (name === "service_overdue") {
    return JSON.stringify(serviceOverdue(input as OverdueInput));
  }
  if (name === "warning_light") {
    return JSON.stringify(warningLights(input as { brand?: string; query?: string; electric?: boolean }));
  }
  if (name === "app_connection") {
    return JSON.stringify(appConnection(input as { brand: string; start_date?: string }));
  }
  if (name === "multimedia") {
    return JSON.stringify(multimedia(input as { external_install?: boolean; deal_name?: string }));
  }
  if (name === "rongad") {
    return JSON.stringify(rongad(input as { service?: RongadService; deal_name?: string; customer_city?: string }, ctx.contacts));
  }
  if (name === "get_form") {
    return JSON.stringify(getForm((input as { form: string }).form));
  }
  if (name === "theft_procedure") {
    return JSON.stringify(theftProcedure(input as { stage?: TheftStage; deal_name?: string }));
  }
  if (name === "damage_report_checklist") {
    return JSON.stringify(damageReport(input as { deal_name?: string; third_party?: boolean }));
  }
  if (name === "service_van") {
    const i = input as { service_id: string; deal_name?: string; fleet?: Fleet };
    return JSON.stringify(serviceVan(i.service_id, i.deal_name, i.fleet, ctx.contacts));
  }
  if (name === "deal_entitlements") {
    const i = input as { deal_name: string; topic?: string; deal_subtype?: "k2k" | "end_of_day" };
    return JSON.stringify(dealEntitlements(i.deal_name, i.topic, i.deal_subtype));
  }
  if (name === "vehicle_card_status") {
    const i = input as { color: string; message?: string; where?: CardWhere };
    return JSON.stringify(cardStatus(i.color, i.message, i.where));
  }
  if (name === "classify_accident") {
    return JSON.stringify(decideAccident(input as AccidentInput));
  }
  if (name === "classify_fault") {
    const i = input as { fault_id: string; deal_name?: string; time?: string; estimate?: FaultEstimate };
    return JSON.stringify(decideFault(i.fault_id, i.deal_name, i.time ?? israelTime(ctx.today ?? new Date()), i.estimate));
  }
  if (name !== "route_vehicle") {
    return JSON.stringify({ error: `Unknown tool: ${name}` });
  }
  return JSON.stringify(routeWithUnknowns(input as RouteInput, ctx.coverage, ctx.today ?? new Date(), ctx.distanceKm));
}
