/**
 * Listener ID resolution in the fixed order of ARCHITECTURE.md#listener-identity.
 *
 * Pure: yes
 * Contract home for: none
 * Roadmap: R2.1
 *
 * When no step applies the code returns an anonymous ID; that fallback must match
 * ARCHITECTURE.md#listener-identity, which R2.1 specs.
 * MOCK(R2.1): consent is passed in as booleans. Real: TCF 2.2 / GPP string parsing, with the vendor
 * list loaded in the background (docs/domain/standards.md).
 */

export interface IdentityInput {
  deviceId?: string;
  appUserId?: string;
  ip?: string;
  userAgent?: string;
  consent: {
    /** Consent to use device identifiers. */
    deviceAccess: boolean;
    /** Allowed to derive an ID from IP + user agent. */
    fingerprinting: boolean;
  };
}

export type ListenerIdKind = "device" | "app" | "ipua" | "anonymous";

export interface ListenerId {
  id: string;
  kind: ListenerIdKind;
  /** IP + user agent IDs are for frequency caps only, never cross-publisher reach. */
  usableForReach: boolean;
}

export function resolveListenerId(input: IdentityInput, newAnonymousId: () => string = () => crypto.randomUUID()): ListenerId {
  if (input.deviceId && input.consent.deviceAccess) return { id: `d:${input.deviceId}`, kind: "device", usableForReach: true };
  if (input.appUserId) return { id: `a:${input.appUserId}`, kind: "app", usableForReach: true };
  if (input.ip && input.userAgent && input.consent.fingerprinting) {
    const hash = Bun.hash(`${input.ip}|${input.userAgent}`).toString(36);
    return { id: `h:${hash}`, kind: "ipua", usableForReach: false };
  }
  return { id: `x:${newAnonymousId()}`, kind: "anonymous", usableForReach: false };
}
