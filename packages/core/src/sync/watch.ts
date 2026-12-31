/**
 * shikumi watch <project | model dir>
 *
 * Pushes the model once, then again whenever a model file changes: 2 s after the last change,
 * one push at a time (a change during a push queues one more). A model whose check fails is
 * not pushed: while a process is being written the folder is broken for minutes, and each
 * broken state would become a version (ADR-0010). Stop it with Ctrl-C.
 */
import { watch as fsWatch } from "node:fs";
import { resolveModel } from "../models.ts";
import { collect, isModelPath } from "./collect.ts";
import { defaultSources, type Sources } from "../settings.ts";
import { syncConfig, type SyncConfig } from "./config.ts";
import { describe, runCheck, sendPush, type CheckSummary, type PushOutcome } from "./push.ts";

export const DEBOUNCE_MS = 2000;

/**
 * Debounce and serialize runs of `task`: `trigger()` schedules one after `delayMs` of quiet;
 * while one runs, further triggers collapse into a single follow-up run.
 */
export function serialDebounce(task: () => Promise<void>, delayMs: number) {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let again = false;
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = task().finally(() => {
      running = undefined;
      if (again) {
        again = false;
        trigger();
      }
    });
    await running;
  };
  const trigger = () => {
    clearTimeout(timer);
    timer = setTimeout(run, delayMs);
  };
  return {
    trigger,
    /** Run now (the first push), without waiting for quiet. */
    now: run,
    stop: () => clearTimeout(timer),
  };
}

const stamp = () => new Date().toLocaleTimeString();

/** One watched push: check, skip when it fails, else push. Logs one line. */
export async function watchedPush(dir: string, config: SyncConfig, log = console.log): Promise<PushOutcome | null> {
  try {
    let summary: CheckSummary;
    try {
      summary = runCheck(dir);
    } catch (e) {
      log(`${stamp()} check didn't finish · not pushed: ${(e as Error).message}`);
      return null;
    }
    if (!summary.ok) {
      log(`${stamp()} check FAILED · ${summary.errors} error(s) · not pushed`);
      return null;
    }
    const { files, unreadable } = collect(dir);
    if (unreadable.length) {
      log(`${stamp()} not valid JSON · not pushed: ${unreadable.join("; ")}`);
      return null;
    }
    const outcome = await sendPush(config, files, summary);
    log(`${stamp()} ${describe(outcome, summary)}`);
    return outcome;
  } catch (e) {
    log(`${stamp()} push failed: ${(e as Error).message}`);
    return null;
  }
}

/** `watch <project | model dir>`: pushes on every passing change until Ctrl-C. */
export async function main(
  argv: string[],
  { usage = "shikumi watch <project | model dir>", sources = defaultSources() }: { usage?: string; sources?: Sources } = {},
): Promise<number> {
  const [target, ...rest] = argv;
  if (!target || rest.length) {
    console.error(`usage: ${usage}`);
    return 2;
  }
  let dir: string;
  let config: SyncConfig;
  try {
    dir = resolveModel(target, sources).dir;
    config = syncConfig(process.env, sources);
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  console.log(`watching ${dir} → ${config.apiUrl} (Ctrl-C to stop)`);
  const runner = serialDebounce(async () => {
    await watchedPush(dir, config);
  }, DEBOUNCE_MS);
  fsWatch(dir, { recursive: true }, (_event, file) => {
    if (file && isModelPath(file.toString())) runner.trigger();
  });
  await runner.now();
  return new Promise<number>(() => {}); // until Ctrl-C
}
