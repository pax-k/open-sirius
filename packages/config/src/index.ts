/**
 * Typed env config and the service port map. Bun loads .env automatically (see .env.example).
 *
 * Pure: no (reads process.env)
 * Contract home for: none (home of service ports, `PORTS`)
 * Roadmap: none of its own; entries add the settings they read (for example R3.1's DSP endpoints)
 *
 * Every service's default port lives here, so services can find each other in local dev
 * (docs/development.md).
 */

export const PORTS = {
  console: 3000,
  "ad-server": 4000,
  "rtb-gateway": 4001,
  tracker: 4002,
  "log-ingest": 4003,
  "stream-workers": 4004,
  "ssai-stitcher": 4005,
  "campaign-api": 4010,
  "snapshot-builder": 4011,
  "pacing-controller": 4012,
  billing: 4013,
  "media-worker": 4014,
  onboarding: 4015,
  "reporting-api": 4016,
  sim: 4090,
} as const;

export type ServiceName = keyof typeof PORTS;

export const SERVICES = Object.keys(PORTS) as ServiceName[];

export function env(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) throw new Error(`missing required env var ${key}`);
  return value;
}

export function envInt(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new Error(`env var ${key} must be an integer, got "${raw}"`);
  return n;
}

const envPrefix = (name: ServiceName) => name.toUpperCase().replaceAll("-", "_");

/** Port for a service: `<SERVICE>_PORT` or the default above. */
export function servicePort(name: ServiceName): number {
  return envInt(`${envPrefix(name)}_PORT`, PORTS[name]);
}

/** Base URL for a service: `<SERVICE>_URL` or localhost on its port. */
export function serviceUrl(name: ServiceName): string {
  return env(`${envPrefix(name)}_URL`, `http://localhost:${servicePort(name)}`);
}
