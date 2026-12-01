/**
 * Our own brands: always go to the authorized garage,
 * regardless of age or mileage.
 */
const OWN_BRAND_ALIASES: Record<string, string[]> = {
  renault: ["רנו", "renault"],
  nissan: ["ניסאן", "ניסן", "nissan"],
  dacia: ["דאצ'יה", "דאציה", "דאצייה", "dacia"],
  chery: ["צ'רי", "צרי", "chery"],
  xpeng: ["אקספנג", "xpeng"],
};

export function normalize(text: string): string {
  return text
    .replace(/ /g, " ")
    .replace(/[׳`’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function isOwnBrand(make: string): boolean {
  const m = normalize(make);
  return Object.values(OWN_BRAND_ALIASES).some((aliases) =>
    aliases.some((a) => m === a || m.startsWith(a + " ")),
  );
}
