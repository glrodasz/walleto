import { AVATAR_FACES, AVATAR_HAIRS } from "../constants";
import faces from "../data/avatarFaces.json";
import type { AvatarChoice, AvatarHair } from "../types";

/**
 * The owner's avatar: one of four DiceBear "Lorelei" faces (CC0, by Lisa
 * Wischofsky) in one of eight hair colors. The faces are drawn ahead of time
 * by `pnpm avatars:generate` and shipped with the app, so showing one never
 * asks another service for anything.
 */

/** What scripts/avatars/generateFaces.mjs paints the hair with. */
const HAIR_PLACEHOLDER = "#ff00ff";

export const HAIR_COLORS: Record<AvatarHair, string> = {
  black: "#2f2b2a",
  brown: "#7a4a2b",
  red: "#c2452d",
  orange: "#f08a24",
  yellow: "#f6cf3b",
  silver: "#b8bdc6",
  pink: "#ef8fb6",
  blue: "#4f8fdc",
};

/** FNV-1a: small, stable, and spreads similar ids apart. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The avatar of someone who hasn't picked one: always the same for the same user id. */
export function defaultAvatar(userId: string): AvatarChoice {
  const h = hash(userId);
  return {
    face: AVATAR_FACES[h % AVATAR_FACES.length],
    hair: AVATAR_HAIRS[Math.floor(h / AVATAR_FACES.length) % AVATAR_HAIRS.length],
  };
}

function isChoice(value: unknown): value is AvatarChoice {
  const v = value as Partial<AvatarChoice> | null | undefined;
  return (
    !!v &&
    (AVATAR_FACES as readonly unknown[]).includes(v.face) &&
    (AVATAR_HAIRS as readonly unknown[]).includes(v.hair)
  );
}

/** The saved choice when it is still one we offer, else the default for this user. */
export function resolveAvatar(saved: unknown, userId: string): AvatarChoice {
  return isChoice(saved) ? saved : defaultAvatar(userId);
}

const uris = new Map<string, string>();

/** The drawing as a `data:` URI for an <img>: nothing is fetched. */
export function avatarDataUri({ face, hair }: AvatarChoice): string {
  const key = `${face}:${hair}`;
  let uri = uris.get(key);
  if (!uri) {
    const svg = faces[face].split(HAIR_PLACEHOLDER).join(HAIR_COLORS[hair]);
    uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    uris.set(key, uri);
  }
  return uri;
}
