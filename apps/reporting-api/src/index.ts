import { servicePort } from "@open-sirius/config";
import { serve } from "@open-sirius/obs";
import { app, log } from "./app";

serve(app, servicePort("reporting-api"), log);
