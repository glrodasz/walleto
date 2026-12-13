import { readFileSync } from "fs";
import path from "path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

const OWNED = [
  "categories",
  "paymentMethods",
  "recurrentTransactions",
  "transactions",
  "accounts",
  "tags",
  "investmentValuations",
] as const;

const ANA = "auth0|ana";
const BEN = "auth0|ben";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-walleto",
    firestore: { rules: readFileSync(path.join(process.cwd(), "firestore.rules"), "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const userId of [ANA, BEN]) {
      await setDoc(doc(db, "users", userId), { mainCurrency: "USD" });
      for (const name of OWNED) {
        await setDoc(doc(db, name, `${name}-${userId}`), { userId, name: "Rent" });
      }
    }
    await setDoc(doc(db, "services", "netflix"), { name: "Netflix" });
    await setDoc(doc(db, "rates", "2026-12-13"), { base: "USD" });
    await setDoc(doc(db, "ratesMeta", "upstreamLease"), { nextAttemptAt: 0 });
  });
});

const as = (userId: string) => env.authenticatedContext(userId).firestore();
const anonymous = () => env.unauthenticatedContext().firestore();

describe.each(OWNED)("%s", (name) => {
  it("lets the owner read their document and list their own", async () => {
    await assertSucceeds(getDoc(doc(as(ANA), name, `${name}-${ANA}`)));
    await assertSucceeds(getDocs(query(collection(as(ANA), name), where("userId", "==", ANA))));
  });

  it("hides another user's documents", async () => {
    await assertFails(getDoc(doc(as(ANA), name, `${name}-${BEN}`)));
    await assertFails(getDocs(query(collection(as(ANA), name), where("userId", "==", BEN))));
    await assertFails(getDocs(collection(as(ANA), name)));
  });

  it("is closed to a signed-out visitor", async () => {
    await assertFails(getDoc(doc(anonymous(), name, `${name}-${ANA}`)));
  });

  it("takes no writes from the browser, not even the owner's", async () => {
    const own = doc(as(ANA), name, `${name}-${ANA}`);
    await assertFails(setDoc(doc(as(ANA), name, "new"), { userId: ANA, name: "New" }));
    await assertFails(updateDoc(own, { name: "Changed" }));
    await assertFails(deleteDoc(own));
  });

  it("can't hand a document to another account", async () => {
    await assertFails(updateDoc(doc(as(ANA), name, `${name}-${ANA}`), { userId: BEN }));
    await assertFails(setDoc(doc(as(ANA), name, "planted"), { userId: BEN, name: "Planted" }));
  });
});

describe("users", () => {
  it("lets a user read only their own profile", async () => {
    await assertSucceeds(getDoc(doc(as(ANA), "users", ANA)));
    await assertFails(getDoc(doc(as(ANA), "users", BEN)));
    await assertFails(getDocs(collection(as(ANA), "users")));
    await assertFails(getDoc(doc(anonymous(), "users", ANA)));
  });

  it("accepts the last-seen stamp, with the server's clock only", async () => {
    await assertSucceeds(updateDoc(doc(as(ANA), "users", ANA), { lastSeenAt: serverTimestamp() }));
    await assertFails(
      updateDoc(doc(as(ANA), "users", ANA), { lastSeenAt: Timestamp.fromMillis(0) })
    );
    await assertFails(updateDoc(doc(as(ANA), "users", BEN), { lastSeenAt: serverTimestamp() }));
  });

  it("refuses any other field, on its own or beside the stamp", async () => {
    const own = doc(as(ANA), "users", ANA);
    await assertFails(updateDoc(own, { mainCurrency: "EUR" }));
    await assertFails(updateDoc(own, { expenseDrafts: [{ id: "x", name: "x" }] }));
    await assertFails(updateDoc(own, { lastSeenAt: serverTimestamp(), onboardingCompleted: true }));
  });

  it("can't be created, replaced or deleted from the browser", async () => {
    await assertFails(setDoc(doc(as("auth0|new"), "users", "auth0|new"), { mainCurrency: "USD" }));
    await assertFails(setDoc(doc(as(ANA), "users", ANA), { lastSeenAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as(ANA), "users", ANA)));
  });
});

describe("shared and server-only collections", () => {
  it("serves the catalogue read-only to signed-in users", async () => {
    await assertSucceeds(getDoc(doc(as(ANA), "services", "netflix")));
    await assertFails(getDoc(doc(anonymous(), "services", "netflix")));
    await assertFails(setDoc(doc(as(ANA), "services", "mine"), { name: "Mine" }));
  });

  it.each([
    ["rates", "2026-12-13"],
    ["ratesMeta", "upstreamLease"],
    ["anythingElse", "doc"],
  ])("keeps %s away from the browser entirely", async (name, id) => {
    await assertFails(getDoc(doc(as(ANA), name, id)));
    await assertFails(setDoc(doc(as(ANA), name, id), { nextAttemptAt: 0 }));
  });
});
