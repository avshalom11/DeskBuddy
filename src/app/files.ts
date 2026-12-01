import forms from "../../data/forms.json" with { type: "json" };

/** Download links for forms the assistant offered in this answer (theft Word form, car-app PDFs). */
export const DOWNLOADS = forms as Record<string, { name: string; file: string }>;

export function filesFromToolCalls(calls: { name: string; input: unknown; result: string }[]): { id: string; name: string; url: string }[] {
  const ids = new Set<string>();
  for (const c of calls) {
    if (c.name === "get_form") {
      const form = (c.input as { form?: string }).form;
      if (form && DOWNLOADS[form]) ids.add(form);
    }
    if (c.name === "theft_procedure") {
      try {
        const t = JSON.parse(c.result) as { stage?: string; self_managed?: string };
        if (t.stage === "report" && !t.self_managed) ids.add("theft_report");
      } catch {
        // not JSON: nothing to offer
      }
    }
    if (c.name === "app_connection") {
      try {
        for (const f of (JSON.parse(c.result) as { forms?: { id: string }[] }).forms ?? []) if (DOWNLOADS[f.id]) ids.add(f.id);
      } catch {
        // ignore
      }
    }
  }
  return [...ids].map((id) => ({ id, name: DOWNLOADS[id].name, url: `/files/${id}` }));
}
