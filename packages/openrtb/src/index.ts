/**
 * OpenRTB 2.6 types (the subset open-sirius uses) and auction helpers.
 *
 * Pure: yes
 * Contract home for: OpenRTB wire format (constitution V, docs/domain/standards.md#openrtb-26)
 * Roadmap: R3.1, R3.2, R3.3, R3.5
 *
 * Prices here are OpenRTB float CPMs; rtb-gateway converts them to integer micros at its boundary
 * (`cpmToMicros`).
 * MOCK(R3.1): types are hand-written and incomplete. Real: validated BidRequest and BidResponse types,
 * with golden fixtures in packages/testkit.
 */
import { MICROS_PER_UNIT, type Micros } from "@open-sirius/schema";

export interface Audio {
  mimes: string[];
  minduration?: number;
  maxduration?: number;
  protocols?: number[];
  startdelay?: number;
}

export interface DealObject {
  id: string;
  bidfloor?: number;
  wseat?: string[];
}

export interface Imp {
  id: string;
  audio?: Audio;
  bidfloor?: number;
  bidfloorcur?: string;
  pmp?: { private_auction?: 0 | 1; deals?: DealObject[] };
}

export interface SupplyChainNode {
  asi: string;
  sid: string;
  hp: 1;
}

export interface SupplyChain {
  complete: 0 | 1;
  ver: "1.0";
  nodes: SupplyChainNode[];
}

export interface BidRequest {
  id: string;
  imp: Imp[];
  /** Max milliseconds allowed for the bid response. */
  tmax?: number;
  app?: { id: string; publisher?: { id: string } };
  site?: { id: string; publisher?: { id: string } };
  source?: { schain?: SupplyChain };
  regs?: { gpp?: string; gpp_sid?: number[] };
  user?: { consent?: string };
}

export interface Bid {
  id: string;
  impid: string;
  /** CPM in the response currency. */
  price: number;
  adm?: string;
  nurl?: string;
  /** Billing notice: fire only when the ad plays. */
  burl?: string;
  lurl?: string;
  adomain?: string[];
  dealid?: string;
}

export interface SeatBid {
  seat?: string;
  bid: Bid[];
}

export interface BidResponse {
  id: string;
  seatbid?: SeatBid[];
  cur?: string;
}

export interface Winner {
  bid: Bid;
  seat?: string;
}

export function isAudioRequest(req: BidRequest): boolean {
  return req.imp.length > 0 && req.imp.every((imp) => imp.audio !== undefined);
}

export function cpmToMicros(cpm: number): Micros {
  return Math.round(cpm * MICROS_PER_UNIT);
}

/**
 * Picks the highest bid at or above the floor.
 * MOCK(R3.2, R3.3): first-price, single impression, no tie-breaking (R3.2) and no deal priority (R3.3).
 */
export function pickWinner(responses: BidResponse[], floorCpm: number): Winner | undefined {
  let best: Winner | undefined;
  for (const res of responses) {
    for (const seatbid of res.seatbid ?? []) {
      for (const bid of seatbid.bid) {
        if (bid.price < floorCpm) continue;
        if (!best || bid.price > best.bid.price) best = { bid, seat: seatbid.seat };
      }
    }
  }
  return best;
}
