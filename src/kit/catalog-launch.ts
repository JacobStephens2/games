import { resumeCatalogLaunch } from "./votes";

// Vote controls usually claim the pending launch during startup. Pages without
// controls still complete the handoff once their startup scripts have run.
document.addEventListener("DOMContentLoaded", resumeCatalogLaunch, { once: true });
