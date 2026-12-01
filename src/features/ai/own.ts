import { type Settings, useSettings } from "../../lib/settings";

export interface OwnProvider {
  id: string;
  label: string;
  keysUrl: string;
  keyHint: string;
  model: string;
}

const OPENAI: OwnProvider = {
  id: "openai",
  label: "OpenAI",
  keysUrl: "https://platform.openai.com/api-keys",
  keyHint: "sk-…",
  model: "gpt-6.1-terra",
};

export const OWN_PROVIDERS: readonly OwnProvider[] = [
  OPENAI,
  {
    id: "anthropic",
    label: "Anthropic",
    keysUrl: "https://platform.claude.com/settings/keys",
    keyHint: "sk-ant-…",
    model: "claude-opus-5-5",
  },
  {
    id: "google",
    label: "Google Gemini",
    keysUrl: "https://aistudio.google.com/apikey",
    keyHint: "AIza…",
    model: "gemini-3.8-flash",
  },
  {
    id: "groq",
    label: "Groq",
    keysUrl: "https://console.groq.com/keys",
    keyHint: "gsk_…",
    model: "qwen/qwen3.8-27b",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keysUrl: "https://openrouter.ai/keys",
    keyHint: "sk-or-…",
    model: "~openai/gpt-sol-latest",
  },
];

type AiSettings = Pick<Settings, "aiMode" | "aiProvider" | "aiKeys" | "aiModels" | "aiKey">;

export function askAs(): { own?: NonNullable<ReturnType<typeof ownCredentials>> } {
  const own = ownCredentials();
  return own ? { own } : {};
}

export const ownProvider = (id: string): OwnProvider => OWN_PROVIDERS.find((p) => p.id === id) ?? OPENAI;

export const ownKeyFor = (settings: AiSettings, provider: string): string =>
  settings.aiKeys[provider] || (provider === "groq" ? settings.aiKey : "");

export function ownCredentials(
  settings: AiSettings = useSettings.getState(),
): { provider: string; key: string; model?: string } | undefined {
  if (settings.aiMode !== "byok") return undefined;
  const provider = ownProvider(settings.aiProvider).id;
  const key = ownKeyFor(settings, provider);
  if (!key) return undefined;
  const model = settings.aiModels[provider]?.trim();
  return { provider, key, ...(model && { model }) };
}
