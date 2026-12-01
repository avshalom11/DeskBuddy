/** Powertrain as written in the vehicle license / fleet system. */
export type Powertrain = "ice" | "hybrid" | "plugin" | "ev";

export interface Vehicle {
  make: string; // e.g. "רנו", "Renault", "טויוטה"
  powertrain: Powertrain;
  roadDate: Date; // מועד עלייה לכביש, as written in the vehicle license
  odometerKm: number;
}

/** What the car is going in for. Only distinctions that change routing today. */
export type JobKind =
  | "brakes_or_service" // brakes or periodic service: Solo / general allowed even under warranty (non-brand cars)
  | "hybrid_system" // anything touching the hybrid / electric drive system
  | "other"; // any other fault: under warranty (< 3 years or < 100,000 km) only the authorized garage // brakes, periodic service, and other simple work

/** authorized = the brand's authorized garage. non_authorized = a Solo garage OR a general garage (neither authorized nor Solo).
 * self_managed = the deal gives nothing (dry without maintenance): the customer arranges everything himself. */
export type GarageTarget = "authorized" | "non_authorized" | "self_managed";

export interface GarageDecision {
  target: GarageTarget;
  /** Short Hebrew reasons the bot shows the representative. */
  reasons: string[];
  /** For non_authorized: the kinds of garage that may be booked. */
  options?: string[];
}

/** none = no transport in this deal (dry): the customer drives in himself. */
export type TransportProvider = "solo" | "branch_driver" | "none";

export interface TransportDecision {
  provider: TransportProvider;
  reasons: string[];
  /** True when the rules could not decide alone and the rep should verify. */
  needsConfirmation: boolean;
  /** What to verify, when needsConfirmation is true. */
  check?: string;
}

export interface CoverageEntry {
  block: number;
  region: string;
  raw: string;
  names: string[];
  radiusKm: number | null;
  withSurroundings: boolean;
}
