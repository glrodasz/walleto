/**
 * Draws the avatar faces once, with DiceBear's "Lorelei" style (CC0, by
 * Lisa Wischofsky), and writes them to data/avatarFaces.json. The app ships
 * those drawings and never loads DiceBear or calls its API, so nothing about
 * the person leaves the browser. Needs Node 22+ (DiceBear's own requirement):
 *
 *   pnpm avatars:generate
 *
 * The hair (and beard) is painted in HAIR_PLACEHOLDER; helpers/avatar.ts swaps
 * it for the chosen color. Keep both in sync.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Avatar, Style } from "@dicebear/core";

const HAIR_PLACEHOLDER = "#ff00ff";

const NO_EXTRAS = {
  glassesProbability: 0,
  beardProbability: 0,
  earringsProbability: 0,
  frecklesProbability: 0,
  hairAccessoriesProbability: 0,
};

/** Every part is named, so the seed decides nothing and a rerun draws the same face. */
const FACES = {
  short: {
    hairVariant: "variant08",
    headVariant: "variant01",
    eyesVariant: "variant04",
    eyebrowsVariant: "variant01",
    mouthVariant: "happy01",
    noseVariant: "variant01",
  },
  bob: {
    hairVariant: "variant15",
    headVariant: "variant02",
    eyesVariant: "variant09",
    eyebrowsVariant: "variant06",
    mouthVariant: "happy09",
    noseVariant: "variant02",
    glassesProbability: 100,
    glassesVariant: "variant01",
  },
  curly: {
    hairVariant: "variant05",
    headVariant: "variant03",
    eyesVariant: "variant02",
    eyebrowsVariant: "variant03",
    mouthVariant: "happy03",
    noseVariant: "variant03",
    beardProbability: 100,
    beardVariant: "variant01",
  },
  bun: {
    hairVariant: "variant45",
    headVariant: "variant04",
    eyesVariant: "variant20",
    eyebrowsVariant: "variant10",
    mouthVariant: "happy06",
    noseVariant: "variant04",
    frecklesProbability: 100,
    earringsProbability: 100,
    earringsVariant: "variant01",
  },
  long: {
    hairVariant: "variant21",
    headVariant: "variant02",
    eyesVariant: "variant06",
    eyebrowsVariant: "variant02",
    mouthVariant: "happy02",
    noseVariant: "variant05",
    earringsProbability: 100,
    earringsVariant: "variant03",
  },
  wavy: {
    hairVariant: "variant24",
    headVariant: "variant01",
    eyesVariant: "variant14",
    eyebrowsVariant: "variant08",
    mouthVariant: "happy12",
    noseVariant: "variant06",
  },
  spiky: {
    hairVariant: "variant27",
    headVariant: "variant03",
    eyesVariant: "variant07",
    eyebrowsVariant: "variant12",
    mouthVariant: "happy07",
    noseVariant: "variant01",
    glassesProbability: 100,
    glassesVariant: "variant02",
  },
  shaved: {
    hairVariant: "variant28",
    headVariant: "variant04",
    eyesVariant: "variant18",
    eyebrowsVariant: "variant05",
    mouthVariant: "happy15",
    noseVariant: "variant02",
    beardProbability: 100,
    beardVariant: "variant02",
    glassesProbability: 100,
    glassesVariant: "variant04",
  },
};

const require = createRequire(import.meta.url);
const definition = JSON.parse(
  readFileSync(require.resolve("@dicebear/styles/lorelei.json"), "utf8")
);
const style = new Style(definition);

const faces = Object.fromEntries(
  Object.entries(FACES).map(([id, parts]) => [
    id,
    new Avatar(style, {
      seed: id,
      ...NO_EXTRAS,
      ...parts,
      hairColor: HAIR_PLACEHOLDER,
    }).toString(),
  ])
);

const target = new URL("../../data/avatarFaces.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(faces, null, 2)}\n`);
console.log(`Wrote ${Object.keys(faces).length} faces to data/avatarFaces.json`);
