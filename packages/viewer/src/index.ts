/**
 * @shikumi-xyz/viewer: the Shikumi model viewer. A host gives it the model files with
 * setModelFiles, then renders <App>. Import "@shikumi-xyz/viewer/style.css" once.
 */
import "./style.css";

export { App } from "./App.tsx";
export { listProjectIds, setModelFiles } from "./model.ts";
export type { LoadedProject } from "./model.ts";
