/**
 * Simple terminal chat for trying the assistant.
 * Usage: ANTHROPIC_API_KEY=... npm run chat
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Assistant, estimateCost, type ImageInput, type ImageType, type PdfInput } from "./ai/assistant.ts";
import { loadAppData } from "./app/setup.ts";

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("Set ANTHROPIC_API_KEY first.");
  process.exit(1);
}

// Real data from data/raw when it exists (never in git); otherwise demo data and roles instead of names.
const { coverage, directory, contacts, realDirectory, realNames } = loadAppData();
console.log(realDirectory ? "Using real data from data/raw/directory.json" : "Using made-up demo data from data/demo/directory.json");
if (Object.keys(contacts).length) console.log("Using private contacts from data/raw");
const assistant = new Assistant({ apiKey, coverage, directory, contacts, realNames, model: process.env.ANTHROPIC_MODEL });
const rl = createInterface({ input: process.stdin, output: process.stdout });

console.log("כתוב שאלה (או 'יציאה' כדי לסיים). לקובץ: @path/to/photo.jpg או @file.pdf או @notes.txt ואחריו השאלה.\n");

const TYPES: Record<string, ImageType> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
/** "@a.jpg @b.pdf @c.txt השאלה" -> images / PDFs as blocks, text files inlined into the message */
function parseImages(line: string): { text: string; images: (ImageInput | PdfInput)[] } {
  const images: (ImageInput | PdfInput)[] = [];
  let inlined = "";
  const text = line.replace(/@(\S+\.(jpe?g|png|webp|gif|pdf|txt|csv|tsv|json|md|xml|html?|log))/gi, (_m, path: string, ext: string) => {
    const e = ext.toLowerCase();
    if (e === "pdf") images.push({ mediaType: "application/pdf", base64: readFileSync(path).toString("base64") });
    else if (TYPES[e]) images.push({ mediaType: TYPES[e], base64: readFileSync(path).toString("base64") });
    else inlined += `\n\n[קובץ מצורף: ${path}]\n` + readFileSync(path, "utf-8").slice(0, 20000);
    return "";
  });
  return { text: (text.trim() || (inlined ? "מה יש בקובץ?" : "")) + inlined, images };
}
while (true) {
  const q = (await rl.question("נציג: ")).trim();
  if (!q) continue;
  if (q === "יציאה") break;
  try {
    const { text, images } = parseImages(q);
    const answer = await assistant.ask(text, images);
    const cost = estimateCost(assistant.model, assistant.lastUsage);
    const u = assistant.lastUsage;
    console.log(`\nעוזר: ${answer}\n`);
    // Cost of this question, so you can measure real usage (cache read = cheap, repeated instructions).
    console.log(
      `[${assistant.model} | קלט ${u.input_tokens}, מהזיכרון ${u.cache_read_input_tokens}, נשמר לזיכרון ${u.cache_creation_input_tokens}, פלט ${u.output_tokens}` +
        (cost !== null ? ` | בערך $${cost.toFixed(4)}]` : "]") + "\n",
    );
  } catch (err) {
    console.error(`\nשגיאה: ${(err as Error).message}\n`);
  }
}
rl.close();
