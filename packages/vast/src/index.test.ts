import { expect, test } from "bun:test";
import { buildVast, expandMacros, formatDuration } from "./index";

test("formatDuration uses HH:MM:SS.mmm", () => {
  expect(formatDuration(30)).toBe("00:00:30.000");
  expect(formatDuration(3725.5)).toBe("01:02:05.500");
});

test("empty VAST means no fill", () => {
  expect(buildVast()).toContain('<VAST version="4.2"/>');
});

test("buildVast includes media, impression and tracking", () => {
  const xml = buildVast({
    adId: "li-1",
    title: "Spot & Co",
    mediaUrl: "https://cdn.example.test/a.mp3",
    mimeType: "audio/mpeg",
    durationSeconds: 30,
    impressionUrls: ["https://t.example.test/i"],
    tracking: { start: ["https://t.example.test/s"], complete: ["https://t.example.test/c"] },
  });
  expect(xml).toContain("<AdTitle>Spot &amp; Co</AdTitle>");
  expect(xml).toContain('<Tracking event="complete"><![CDATA[https://t.example.test/c]]></Tracking>');
  expect(xml).toContain('type="audio/mpeg"');
});

test("expandMacros fills known macros and leaves others", () => {
  expect(expandMacros("https://x.test/?t=[TIMESTAMP]&e=[ERRORCODE]", { TIMESTAMP: "1" })).toBe(
    "https://x.test/?t=1&e=[ERRORCODE]",
  );
});
