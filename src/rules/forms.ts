import catalog from "../../data/forms.json" with { type: "json" };

/** Blank forms the bot can hand the rep on request. Files live in templates/ (author metadata stripped). */
export const FORMS = catalog as Record<string, { name: string; file: string }>;

export function getForm(id: string): { found: boolean; name?: string; file?: string } {
  const f = FORMS[id];
  return f ? { found: true, ...f } : { found: false };
}
