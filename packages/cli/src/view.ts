/**
 * `shikumi view` (ADR-0007): the viewer on the models of this machine. A small node:http
 * server, on 127.0.0.1 only because the files name a private repo's code, that serves
 *   GET /            the viewer app, built into dist/viewer/ by the package build
 *   GET /files.json  every .json file of the models, keyed `<project id>/<path in the model>`
 *   GET /events      server-sent events: `reload` after a model file changes
 * The files are read on each request, so a reload always shows the folders as they are.
 */
import { existsSync, readFileSync, statSync, watch, type FSWatcher } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { ModelDir } from "@shikumi-xyz/core/models";
import { collect, isModelPath } from "@shikumi-xyz/core/sync/collect";

export const DEFAULT_PORT = 5188;
/** Without --port, the ports tried from DEFAULT_PORT up when one is in use (e.g. a viewer left running). */
export const PORT_TRIES = 20;
const RELOAD_DEBOUNCE_MS = 150;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

/**
 * The built viewer app: dist/viewer/ next to the bundle (dist/shikumi.js), or, when running from
 * src/ in the repo, the package's dist/viewer/ from the last build.
 */
export function viewerAppDir(moduleUrl: string = import.meta.url): string {
  const here = fileURLToPath(new URL(".", moduleUrl));
  return here.endsWith(`${sep}src${sep}`) ? join(here, "..", "dist", "viewer") : join(here, "viewer");
}

/** Every model file, keyed as the viewer reads them. Unreadable files are left out (the viewer reports missing ones). */
export function modelFiles(models: ModelDir[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { id, dir } of models)
    for (const [path, value] of Object.entries(collect(dir).files)) out[`${id}/${path}`] = value;
  return out;
}

export interface Viewing {
  url: string;
  close(): Promise<void>;
}

/**
 * `port` given: that port or an error. Left out: DEFAULT_PORT, or the next free one of PORT_TRIES.
 * Always on 127.0.0.1 (ADR-0007).
 */
export async function serveViewer(opts: { models: ModelDir[]; port?: number; appDir?: string }): Promise<Viewing> {
  const appDir = resolve(opts.appDir ?? viewerAppDir());
  if (!existsSync(join(appDir, "index.html")))
    throw new Error(`the viewer app is not built (${appDir}): run pnpm build in the shikumi-cli repo`);

  const clients = new Set<ServerResponse>();
  let timer: NodeJS.Timeout | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const c of clients) c.write("data: reload\n\n");
    }, RELOAD_DEBOUNCE_MS);
  };
  const watchers: FSWatcher[] = opts.models.map(({ dir }) =>
    watch(dir, { recursive: true }, (_event, file) => {
      if (file && isModelPath(file.toString())) changed();
    }),
  );

  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    if (path === "/files.json") {
      res.writeHead(200, { "Content-Type": TYPES[".json"], "Cache-Control": "no-store" });
      res.end(JSON.stringify(modelFiles(opts.models)));
      return;
    }
    if (path === "/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
      res.write(": connected\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    // The app's own files only: anything that resolves outside appDir is refused.
    const file = resolve(appDir, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(appDir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });

  const candidates =
    opts.port !== undefined ? [opts.port] : Array.from({ length: PORT_TRIES }, (_, i) => DEFAULT_PORT + i);
  try {
    if (!(await listenOnFirstFree(server, candidates))) {
      const ports = candidates.length === 1 ? `port ${candidates[0]} is` : `ports ${candidates[0]}–${candidates.at(-1)} are all`;
      throw new Error(`${ports} in use (another shikumi view?): stop it, or pick a free port with --port <n>`);
    }
  } catch (e) {
    for (const w of watchers) w.close();
    throw e;
  }
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    close: async () => {
      clearTimeout(timer);
      for (const w of watchers) w.close();
      for (const c of clients) c.end();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** Listen on the first of `ports` not in use; false when all are. Any other error is thrown. */
async function listenOnFirstFree(server: Server, ports: number[]): Promise<boolean> {
  for (const port of ports) {
    const busy = await new Promise<boolean>((ok, fail) => {
      const onError = (e: NodeJS.ErrnoException) => (e.code === "EADDRINUSE" ? ok(true) : fail(e));
      server.once("error", onError);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", onError);
        ok(false);
      });
    });
    if (!busy) return true;
  }
  return false;
}
