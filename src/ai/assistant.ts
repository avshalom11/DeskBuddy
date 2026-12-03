import { buildSystemPrompt } from "./system-prompt.ts";
import { withRealNames } from "../app/setup.ts";
import { buildTools, runTool, type ToolContext } from "./tools.ts";

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-haiku-5-5"; // cheapest; override with ANTHROPIC_MODEL (e.g. claude-sonnet-5-5)

/** USD per million tokens: base input, 5-minute cache write, cache read, output. Prompts up to 100K tokens. */
const PRICES: Record<string, { input: number; write: number; read: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, write: 0.125, read: 0.01, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, write: 2.5, read: 0.1, output: 10 },
};
const MAX_TOOL_ROUNDS = 5;

type TextBlock = { type: "text"; text: string };
type ToolUseBlock = { type: "tool_use"; id: string; name: string; input: unknown };
type ToolResultBlock = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type ImageBlock = { type: "image"; source: { type: "base64"; media_type: ImageType; data: string } };
type DocumentBlock = { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } };
type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock | ImageBlock | DocumentBlock;

export type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";
/** A photo the rep attaches: dashboard, a single warning light, or a vehicle card screenshot. */
export interface ImageInput {
  mediaType: ImageType;
  base64: string;
}
/** A PDF the rep attaches (Claude reads its text and pages). */
export interface PdfInput {
  mediaType: "application/pdf";
  base64: string;
}

export interface Message {
  role: "user" | "assistant";
  content: string | ContentBlock[];
}

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

interface ApiResponse {
  content: ContentBlock[];
  stop_reason: string;
  usage?: Usage;
}

/** Estimated USD cost of the usage, or null for a model without a price here. */
export function estimateCost(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const m = 1_000_000;
  return (
    (u.input_tokens * p.input + (u.cache_creation_input_tokens ?? 0) * p.write + (u.cache_read_input_tokens ?? 0) * p.read + u.output_tokens * p.output) / m
  );
}

type Cached<T> = T & { cache_control?: { type: "ephemeral" } };
const EPHEMERAL = { type: "ephemeral" as const };

/**
 * Prompt caching. Breakpoint 1: the system prompt (caches tools + system, which never change).
 * Breakpoint 2: the last block of the conversation, so the next tool round re-reads it from the cache.
 */
function withCacheBreakpoint(history: Message[]): Message[] {
  if (!history.length) return history;
  const out = history.slice(0, -1);
  const last = history[history.length - 1];
  const blocks: Cached<ContentBlock>[] = typeof last.content === "string" ? [{ type: "text", text: last.content }] : last.content.map((b) => ({ ...b }));
  blocks[blocks.length - 1] = { ...blocks[blocks.length - 1], cache_control: EPHEMERAL };
  out.push({ role: last.role, content: blocks });
  return out;
}

export interface AssistantOptions extends ToolContext {
  apiKey: string;
  model?: string;
  fetchFn?: typeof fetch; // injectable for tests
}

const NUDGE =
  "(Internal note, not from the rep: you have not replied yet. Reply to the rep now in Hebrew: say what you can already tell, and ask for the missing details in one short question, e.g. which area for a garage.)";
const MISSING_DETAILS_REPLY = "כדי לענות חסרים לי עוד כמה פרטים. תכתוב לי את היצרן והדגם, האזור או העיר, ומה הבעיה, ואני אמשיך מכאן.";

export class Assistant {
  readonly history: Message[] = [];
  /** Tools Claude called during the last ask(), with their results (for download links in the web app). */
  lastToolCalls: { name: string; input: unknown; result: string }[] = [];
  /** Tokens used by the last ask() (all tool rounds together), for cost checks. */
  lastUsage: Usage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  private readonly opts: AssistantOptions;

  constructor(opts: AssistantOptions) {
    this.opts = opts;
  }

  /** Send one rep message (optionally with photos) and run the tool loop until Claude gives a final answer. */
  get model(): string {
    return this.opts.model ?? DEFAULT_MODEL;
  }

  async ask(text: string, images: (ImageInput | PdfInput)[] = []): Promise<string> {
    this.lastUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    this.lastToolCalls = [];
    this.history.push({
      role: "user",
      content: images.length
        ? [
            ...images.map((i): ImageBlock | DocumentBlock =>
              i.mediaType === "application/pdf"
                ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: i.base64 } }
                : { type: "image", source: { type: "base64", media_type: i.mediaType, data: i.base64 } },
            ),
            { type: "text", text: text || "מה יש בתמונה?" },
          ]
        : text,
    });

    let nudged = false;
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await this.call();
      if (res.usage) {
        const u = this.lastUsage;
        u.input_tokens += res.usage.input_tokens;
        u.output_tokens += res.usage.output_tokens;
        u.cache_creation_input_tokens! += res.usage.cache_creation_input_tokens ?? 0;
        u.cache_read_input_tokens! += res.usage.cache_read_input_tokens ?? 0;
      }
      this.history.push({ role: "assistant", content: res.content });

      const toolUses = res.content.filter((b): b is ToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || toolUses.length === 0) {
        const answer = res.content
          .filter((b): b is TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim();
        if (answer) return answer;
        // The model ended without a word (it happens when details are missing). Ask once more for a reply.
        this.history.pop();
        if (nudged) {
          this.history.push({ role: "assistant", content: [{ type: "text", text: MISSING_DETAILS_REPLY }] });
          return MISSING_DETAILS_REPLY;
        }
        nudged = true;
        const last = this.history[this.history.length - 1];
        const blocks = typeof last.content === "string" ? [{ type: "text", text: last.content } as TextBlock] : last.content;
        last.content = [...blocks, { type: "text", text: NUDGE } as TextBlock];
        continue;
      }

      const results: ToolResultBlock[] = toolUses.map((t) => {
        try {
          const content = withRealNames(runTool(t.name, t.input, this.opts), this.opts.realNames);
          this.lastToolCalls.push({ name: t.name, input: t.input, result: content });
          return { type: "tool_result", tool_use_id: t.id, content };
        } catch (err) {
          return { type: "tool_result", tool_use_id: t.id, content: String(err), is_error: true };
        }
      });
      this.history.push({ role: "user", content: results });
    }
    throw new Error("Too many tool rounds without a final answer");
  }

  private async call(): Promise<ApiResponse> {
    const fetchFn = this.opts.fetchFn ?? fetch;
    const res = await fetchFn(API_URL, {
      method: "POST",
      headers: {
        "x-api-key": this.opts.apiKey,
        "anthropic-version": API_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        system: [{ type: "text", text: buildSystemPrompt(this.opts.directory, this.opts.realNames), cache_control: EPHEMERAL }],
        tools: buildTools(this.opts.directory),
        messages: withCacheBreakpoint(this.history),
      }),
    });
    if (!res.ok) {
      throw new Error(`Claude API error ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as ApiResponse;
  }
}
