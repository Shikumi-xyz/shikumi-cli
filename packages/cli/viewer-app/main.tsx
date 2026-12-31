/**
 * The app `shikumi view` serves (src/view.ts): the viewer on the files of /files.json, loaded
 * again (and the viewer remounted) whenever the server says a model file changed.
 */
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App, setModelFiles } from "@shikumi-xyz/viewer";
import "@shikumi-xyz/viewer/style.css";

async function load(): Promise<void> {
  const res = await fetch("/files.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`files.json: HTTP ${res.status}`);
  setModelFiles(await res.json());
}

function Local() {
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const events = new EventSource("/events");
    events.onmessage = (e) => {
      if (e.data === "reload")
        load().then(() => setVersion((v) => v + 1), (err: Error) => setError(err.message));
    };
    return () => events.close();
  }, []);
  if (error) return <div className="empty">Can't load the models: {error}. Is shikumi view still running?</div>;
  return <App key={version} />;
}

load().then(
  () =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <Local />
      </StrictMode>,
    ),
  (err: Error) => {
    document.getElementById("root")!.textContent = `Can't load the models: ${err.message}`;
  },
);
