/**
 * Where to push and with which key (ADR-0003, ADR-0004): SHIKUMI_API_URL / SHIKUMI_API_KEY, else the
 * `sync` section of the first config source that has one (settings.ts: the user config). The section comes whole from one file, so a key is
 * never sent to another file's URL. Nothing is ever read from or written to a model's own
 * directory, which is usually committed.
 */
import { ConfigError, firstWith, defaultSources, tildify, type Sources } from "../settings.ts";

export { ConfigError };

export const DEFAULT_API_URL = "https://api.shikumi.xyz";

export interface SyncConfig {
  apiUrl: string;
  apiKey: string;
  /** Where the key came from, for messages: "environment" or a config file. */
  from: string;
}

export function syncConfig(env: NodeJS.ProcessEnv = process.env, sources: Sources = defaultSources(env)): SyncConfig {
  const found = firstWith(sources, "sync");
  const local = found?.value ?? {};
  const envKey = env.SHIKUMI_API_KEY?.trim();
  const apiKey = envKey || local.apiKey;
  if (!apiKey)
    throw new ConfigError(
      "No Shikumi API key. Make one in the web app (account menu → API keys), then run " +
        "`npx @shikumi-xyz/cli key set`, set SHIKUMI_API_KEY, or add " +
        `"sync": { "apiKey": "shk_…" } to ${sources.files.map(tildify).join(" or ")}.`,
    );
  if (!apiKey.startsWith("shk_")) throw new ConfigError("The Shikumi API key should start with shk_.");
  const apiUrl = (env.SHIKUMI_API_URL?.trim() || local.apiUrl || DEFAULT_API_URL).replace(/\/+$/, "");
  return { apiUrl, apiKey, from: envKey ? "environment" : tildify(found!.file) };
}
