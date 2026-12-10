import { AVATAR_FACES, AVATAR_HAIRS } from "../constants";
import faces from "../data/avatarFaces.json";
import { HAIR_COLORS, avatarDataUri, defaultAvatar, resolveAvatar } from "./avatar";

describe("defaultAvatar", () => {
  it("is stable for the same user id", () => {
    expect(defaultAvatar("auth0|abc123")).toEqual(defaultAvatar("auth0|abc123"));
  });

  it("only hands out faces and colors the picker offers", () => {
    for (let i = 0; i < 200; i++) {
      const { face, hair } = defaultAvatar(`auth0|user-${i}`);
      expect(AVATAR_FACES).toContain(face);
      expect(AVATAR_HAIRS).toContain(hair);
    }
  });

  it("spreads users over every face and every color", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const { face, hair } = defaultAvatar(`auth0|user-${i}`);
      seen.add(`${face}:${hair}`);
    }
    expect(seen.size).toBe(AVATAR_FACES.length * AVATAR_HAIRS.length);
  });
});

describe("resolveAvatar", () => {
  it("keeps a saved choice", () => {
    expect(resolveAvatar({ face: "bun", hair: "orange" }, "auth0|x")).toEqual({
      face: "bun",
      hair: "orange",
    });
  });

  it("falls back to the default when nothing usable is saved", () => {
    const fallback = defaultAvatar("auth0|x");
    expect(resolveAvatar(undefined, "auth0|x")).toEqual(fallback);
    expect(resolveAvatar({ face: "retired", hair: "orange" }, "auth0|x")).toEqual(fallback);
    expect(resolveAvatar({ face: "bun" }, "auth0|x")).toEqual(fallback);
  });
});

describe("avatarDataUri", () => {
  it("offers yellow and orange hair", () => {
    expect(AVATAR_HAIRS).toEqual(expect.arrayContaining(["yellow", "orange"]));
    expect(AVATAR_HAIRS).toHaveLength(16);
    expect(AVATAR_FACES).toHaveLength(8);
  });

  it("has a drawing for every face, each with hair to color", () => {
    for (const face of AVATAR_FACES) {
      expect(faces[face]).toContain("#ff00ff");
    }
  });

  it("paints the hair in the chosen color and stays an inline image", () => {
    const uri = avatarDataUri({ face: "short", hair: "yellow" });
    const svg = decodeURIComponent(uri.replace("data:image/svg+xml,", ""));
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    expect(svg).toContain(HAIR_COLORS.yellow);
    expect(svg).not.toContain("#ff00ff");
  });

  it("never points at another host", () => {
    for (const face of AVATAR_FACES) {
      const svg = decodeURIComponent(avatarDataUri({ face, hair: "blue" }));
      expect(svg).not.toMatch(/(?:href|src)="https?:/);
      expect(svg).not.toContain("<script");
    }
  });
});
