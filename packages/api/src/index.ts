/**
 * Control-plane Hono routers and the typed Hono RPC clients the console calls.
 *
 * Pure: no (HTTP routers)
 * Contract home for: control-plane HTTP APIs (constitution V)
 * Roadmap: R0.6, R1.1, R1.2, R1.9, R2.6, R3.3, R4.1, R5.1, R5.3
 *
 * Each router is defined here once and takes its dependencies (a store or data source) as arguments.
 * The owning app mounts it (campaign-api, reporting-api, onboarding) and the console gets a typed
 * client through `hc`, so apps never import other apps (ADR 0001, ARCHITECTURE.md#apps).
 * Request schemas are local Zod objects until R0.6 moves them onto packages/schema.
 */
import { zValidator } from "@hono/zod-validator";
import type { Campaign } from "@open-sirius/schema";
import { Hono } from "hono";
import { hc } from "hono/client";
import { z } from "zod";

// ---- Campaigns (apps/campaign-api) ----

export const createCampaignInput = z.object({
  advertiserId: z.string().min(1),
  name: z.string().min(1),
  timezone: z.string().default("UTC"),
  startsAt: z.string(),
  endsAt: z.string(),
});

export type CreateCampaignInput = z.infer<typeof createCampaignInput>;

export interface CampaignStore {
  list(): Promise<Campaign[]>;
  create(input: CreateCampaignInput): Promise<Campaign>;
}

export function campaignRoutes(store: CampaignStore) {
  return new Hono()
    .get("/campaigns", async (c) => c.json({ campaigns: await store.list() }))
    .post("/campaigns", zValidator("json", createCampaignInput), async (c) => c.json(await store.create(c.req.valid("json")), 201));
}

export type CampaignApi = ReturnType<typeof campaignRoutes>;

/**
 * MOCK(R1.1): test double in the main export, and campaign-api imports it today. Production code must
 * stop importing it. Real: a Postgres store that writes an outbox row per change; R1.1 moves this class
 * to this package's `testing` export (docs/adr/0004-postgres-outbox-and-job-table.md).
 */
export class InMemoryCampaignStore implements CampaignStore {
  private readonly campaigns: Campaign[] = [];

  async list(): Promise<Campaign[]> {
    return this.campaigns;
  }

  async create(input: CreateCampaignInput): Promise<Campaign> {
    const campaign: Campaign = { id: `cmp-${crypto.randomUUID().slice(0, 8)}`, ...input };
    this.campaigns.push(campaign);
    return campaign;
  }
}

// ---- Reports (apps/reporting-api) ----

export const deliveryQuery = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

export interface DeliveryRow {
  date: string;
  lineItemId: string;
  impressions: number;
  completes: number;
  spendMicros: number;
}

export interface DeliverySource {
  delivery(from?: string, to?: string): Promise<DeliveryRow[]>;
}

export function reportingRoutes(source: DeliverySource) {
  return new Hono().get("/reports/delivery", zValidator("query", deliveryQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    return c.json({ rows: await source.delivery(from, to) });
  });
}

export type ReportingApi = ReturnType<typeof reportingRoutes>;

// ---- Onboarding (apps/onboarding) ----

export const proposeInput = z.object({
  sourceId: z.string().min(1),
  csv: z.string().min(1),
});

export type ProposeInput = z.infer<typeof proposeInput>;

export interface ProposedField {
  sourceField: string;
  targetField: string | null;
  confidence: number;
  reason: string;
}

export interface ProposalResult {
  sourceId: string;
  model: string;
  mappings: ProposedField[];
  valid: boolean;
  errors: string[];
}

export function onboardingRoutes(propose: (input: ProposeInput) => Promise<ProposalResult>) {
  return new Hono().post("/sources/propose", zValidator("json", proposeInput), async (c) => c.json(await propose(c.req.valid("json"))));
}

export type OnboardingApi = ReturnType<typeof onboardingRoutes>;

// ---- Typed clients for the console ----

export const campaignClient = (baseUrl: string, init?: RequestInit) => hc<CampaignApi>(baseUrl, { init });
export const reportingClient = (baseUrl: string, init?: RequestInit) => hc<ReportingApi>(baseUrl, { init });
export const onboardingClient = (baseUrl: string, init?: RequestInit) => hc<OnboardingApi>(baseUrl, { init });
