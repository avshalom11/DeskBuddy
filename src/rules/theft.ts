import catalog from "../../data/theft.json" with { type: "json" };
import { dealKind, isSelfManaged } from "./deals.ts";

/**
 * Stolen car (נוהל גניבה), in two stages:
 * 1. report: system form (like an accident without a third party) + the Word form, send the customer to file a
 *    complaint at a police station in person, email the forms, call a security officer (קב"ט). No replacement car yet.
 * 2. police forms received: forward them on the same email, call a security officer again for approval.
 *    NO replacement car without a security officer's approval. Then: wet / rental -> the branch delivers it;
 *    dry -> the customer picks it up at the branch, in opening hours only.
 * Roles only: no personal names are kept here.
 */

export type TheftStage = "report" | "police_forms_received";

export interface TheftAnswer {
  stage: TheftStage;
  steps: string[];
  replacement: string;
  email_to?: string[];
  word_form_fields?: string[]; // the Word theft form, filled with the customer at the report stage
  self_managed?: string;
}

export function theftProcedure(opts: { stage?: TheftStage; deal_name?: string } = {}): TheftAnswer {
  const stage = opts.stage ?? "report";
  const kind = opts.deal_name ? dealKind(opts.deal_name) : null;
  if (isSelfManaged(kind)) return { stage, steps: [], replacement: "", self_managed: catalog.self_managed };

  const dealRecipient =
    kind === "rental"
      ? catalog.recipients_by_deal.rental
      : kind
        ? catalog.recipients_by_deal.lease
        : catalog.recipients_by_deal.unknown;
  const emailTo = [...catalog.recipients_base, dealRecipient];

  const after = catalog.replacement_after_approval;
  const replacement =
    kind === "wet" || kind === "rental" ? after.branch_delivers : kind === "dry" ? after.customer_picks_up : after.unknown;

  if (stage === "police_forms_received") {
    return { stage, steps: catalog.police_forms_received, replacement, email_to: emailTo };
  }
  const steps = catalog.report.map((s) => s.replace("{recipients}", emailTo.join(", ")));
  return { stage, steps, replacement, email_to: emailTo, word_form_fields: catalog.word_form_fields };
}
