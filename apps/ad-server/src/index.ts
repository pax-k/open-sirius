import { servicePort } from "@open-sirius/config";
import { serve } from "@open-sirius/obs";
import { app, log } from "./app";

// MOCK(R1.4): always ready. Real: ready only after the first snapshot has loaded
// (ARCHITECTURE.md#1-control-plane--hot-path, docs/adr/0002-snapshots-in-object-storage.md).
serve(app, servicePort("ad-server"), log);
