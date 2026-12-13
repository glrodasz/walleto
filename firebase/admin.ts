import { config as loadEnv } from "dotenv";
import fs from "fs";
import path from "path";
import { cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { FieldPath, FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";

// Scripts (seed, migrate) import this module directly; Next.js loads .env.local itself.
// dotenv does not override vars already set in the environment.
loadEnv({ path: path.join(process.cwd(), ".env.local") });

function loadServiceAccount(): Record<string, unknown> | null {
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_B64;
  if (b64) {
    try {
      return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    } catch (err) {
      console.error(
        "[firebase/admin] FIREBASE_SERVICE_ACCOUNT_B64 is set but failed to parse:",
        (err as Error).message
      );
      return null;
    }
  }

  const env = process.env.NODE_ENV === "production" ? "prod" : "dev";
  const keyPath = path.join(process.cwd(), "firebase", `serviceAccountKey.${env}.json`);
  if (fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, "utf8"));
  }

  return null;
}

if (!getApps().length) {
  const serviceAccountKey = loadServiceAccount();
  if (serviceAccountKey) {
    initializeApp({
      credential: cert(serviceAccountKey as ServiceAccount),
      databaseURL: `https://${serviceAccountKey.project_id}.firebaseio.com`,
    });
  } else {
    console.warn(
      "[firebase/admin] No credentials found (FIREBASE_SERVICE_ACCOUNT_B64 or local JSON). Skipping initializeApp."
    );
  }
}

/**
 * The server's one door to Firestore: `admin.firestore()` is the database, and the
 * value helpers hang off it (`admin.firestore.FieldValue`, `.Timestamp`, `.FieldPath`).
 * firebase-admin 14 only ships the modular entry points, so this is built from them.
 */
const admin = {
  firestore: Object.assign(() => getFirestore(), { FieldPath, FieldValue, Timestamp }),
};

export default admin;
