/**
 * VAST 4.x builder for audio ads and macro expansion.
 *
 * Pure: yes
 * Contract home for: VAST wire format (constitution V, docs/domain/standards.md)
 * Roadmap: R1.5, R3.2
 *
 * MOCK(R3.2): InLine ads only. Real: R3.2 wraps a DSP's `adm` in our VAST wrapper; companions and
 * other optional elements are Later (ROADMAP.md#later).
 */

export type TrackingEvent = "start" | "firstQuartile" | "midpoint" | "thirdQuartile" | "complete";

export interface VastAd {
  adId: string;
  title: string;
  mediaUrl: string;
  mimeType: string;
  durationSeconds: number;
  impressionUrls: string[];
  tracking: Partial<Record<TrackingEvent, string[]>>;
  errorUrl?: string;
}

const VERSION = "4.2";

/** Formats seconds as the VAST duration HH:MM:SS.mmm. */
export function formatDuration(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(rest, 3)}`;
}

/** Replaces IAB macros such as [TIMESTAMP] or [CACHEBUSTING]. Unknown macros are left as they are. */
export function expandMacros(url: string, values: Record<string, string>): string {
  return url.replace(/\[([A-Z_]+)\]/g, (match, name: string) =>
    name in values ? encodeURIComponent(values[name]!) : match,
  );
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const cdata = (value: string) => `<![CDATA[${value.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;

/** Builds a VAST document. With no ad, returns an empty VAST, which players treat as "no fill". */
export function buildVast(ad?: VastAd): string {
  if (!ad) return `<?xml version="1.0" encoding="UTF-8"?>\n<VAST version="${VERSION}"/>`;

  const impressions = ad.impressionUrls.map((u) => `      <Impression>${cdata(u)}</Impression>`).join("\n");
  const tracking = Object.entries(ad.tracking)
    .flatMap(([event, urls]) => (urls ?? []).map((u) => `              <Tracking event="${event}">${cdata(u)}</Tracking>`))
    .join("\n");
  const error = ad.errorUrl ? `\n      <Error>${cdata(ad.errorUrl)}</Error>` : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<VAST version="${VERSION}">
  <Ad id="${escapeXml(ad.adId)}">
    <InLine>
      <AdSystem>open-sirius</AdSystem>
      <AdTitle>${escapeXml(ad.title)}</AdTitle>
${impressions}${error}
      <Creatives>
        <Creative>
          <Linear>
            <Duration>${formatDuration(ad.durationSeconds)}</Duration>
            <TrackingEvents>
${tracking}
            </TrackingEvents>
            <MediaFiles>
              <MediaFile delivery="progressive" type="${escapeXml(ad.mimeType)}">${cdata(ad.mediaUrl)}</MediaFile>
            </MediaFiles>
          </Linear>
        </Creative>
      </Creatives>
    </InLine>
  </Ad>
</VAST>`;
}
