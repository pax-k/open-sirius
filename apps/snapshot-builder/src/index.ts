import { servicePort } from "@open-sirius/config";
import { serve } from "@open-sirius/obs";
import { app, log, start } from "./app";

serve(app, servicePort("snapshot-builder"), log);
start();
