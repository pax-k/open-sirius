import { expect, test } from "bun:test";
import { cpmToMicros, pickWinner, type BidResponse } from "./index";

const responses: BidResponse[] = [
  { id: "r", seatbid: [{ seat: "dsp-a", bid: [{ id: "a", impid: "1", price: 4 }] }] },
  { id: "r", seatbid: [{ seat: "dsp-b", bid: [{ id: "b", impid: "1", price: 9 }] }] },
  { id: "r", seatbid: [{ seat: "dsp-c", bid: [{ id: "c", impid: "1", price: 1 }] }] },
];

test("pickWinner returns the highest bid above the floor", () => {
  expect(pickWinner(responses, 2)?.seat).toBe("dsp-b");
});

test("pickWinner returns nothing when every bid is under the floor", () => {
  expect(pickWinner(responses, 10)).toBeUndefined();
});

test("cpmToMicros avoids float drift", () => {
  expect(cpmToMicros(12.34)).toBe(12_340_000);
});
