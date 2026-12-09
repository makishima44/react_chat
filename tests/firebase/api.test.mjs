import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { deleteApp, getApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, updateProfile } from "firebase/auth";
import { collection, doc, getDoc, getDocs, getFirestore, orderBy, query, serverTimestamp, setDoc } from "firebase/firestore";

if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.GCLOUD_PROJECT !== "demo-after-hours") {
  throw new Error("API tests require the isolated demo-after-hours emulator.");
}
let api;
let db;
let currentUser;
let targetUser;
let chatId;

before(async () => {
  await mkdir(new URL("../../.firebase/tests/", import.meta.url), { recursive: true });
  // Bundle the real application helpers, retaining the actual Firebase SDK.
  // Only test configuration is injected; no production .env is loaded.
  await build({
    stdin: { contents: 'export * from "./src/shared/api/firebase/directChats.ts"; export * from "./src/shared/api/firebase/syncUserProfile.ts";', resolveDir: process.cwd(), sourcefile: "firebase-test-entry.ts" },
    outfile: ".firebase/tests/api.mjs", bundle: true, platform: "node", format: "esm", packages: "external",
    tsconfig: "tsconfig.app.json", loader: { ".png": "dataurl" },
    define: {
      "import.meta.env": JSON.stringify({ DEV: true, VITE_FIREBASE_USE_EMULATORS: "true", VITE_FIREBASE_PROJECT_ID: "demo-after-hours", VITE_FIREBASE_API_KEY: "demo-after-hours-api-key", VITE_FIREBASE_AUTH_DOMAIN: "demo-after-hours.firebaseapp.com", VITE_FIREBASE_STORAGE_BUCKET: "demo-after-hours.appspot.com", VITE_FIREBASE_MESSAGING_SENDER_ID: "1234567890", VITE_FIREBASE_APP_ID: "test" }),
      "import.meta.hot": "undefined",
    },
  });
  api = await import(new URL("../../.firebase/tests/api.mjs", import.meta.url));
  db = getFirestore();
  const { user } = await createUserWithEmailAndPassword(getAuth(), `api-${Date.now()}@example.test`, "Local-only-123!");
  await updateProfile(user, { displayName: "API Alice" });
  // Auth bootstrap and login/registration can race. Both calls must succeed.
  await Promise.all([api.syncUserProfile(user), api.syncUserProfile(user)]);
  currentUser = { userId: user.uid, displayName: "API Alice", email: user.email, avatarId: "astronaut" };
  targetUser = { userId: "api-test-bob", displayName: "API Bob", email: "" };
});
after(async () => { if (api) await deleteApp(getApp()); });

async function assertSummary() {
  const chat = (await getDoc(doc(db, "directChats", chatId))).data();
  const messages = await getDocs(query(collection(db, "directChats", chatId, "messages"), orderBy("createdAt", "desc")));
  const latest = messages.docs[0];
  assert.equal(chat.lastMessageId, latest?.id ?? null);
  assert.equal(chat.lastMessageText, latest?.data().text ?? "");
  assert.equal(chat.lastMessageSenderId, latest?.data().userId ?? null);
  return messages.docs;
}

test("real profile sync is atomic, races safely and publishes no email", async () => {
  const uid = currentUser.userId;
  const privateData = (await getDoc(doc(db, "users", uid))).data();
  const publicData = (await getDoc(doc(db, "publicProfiles", uid))).data();
  assert.equal(privateData.email, currentUser.email);
  assert.deepEqual(Object.keys(publicData).sort(), ["avatarId", "displayName", "displayNameLower"]);
  const result = await api.searchUserProfiles("api al", "another-user");
  assert.equal(result.some((profile) => profile.id === uid), true);
  assert.equal(result.some((profile) => "email" in profile), false);
});

test("concurrent getOrCreate keeps deterministic identity and never resets an existing summary", async () => {
  const ids = await Promise.all([api.getOrCreateDirectChat(currentUser, targetUser), api.getOrCreateDirectChat(currentUser, targetUser)]);
  assert.equal(ids[0], ids[1]);
  chatId = ids[0];
  await api.sendDirectMessage({ chatId, currentUser, text: "first" });
  await api.getOrCreateDirectChat(currentUser, targetUser);
  assert.equal((await getDoc(doc(db, "directChats", chatId))).data().lastMessageText, "first");
  await assertSummary();
});

test("edit/delete recompute summary atomically, including a legacy chat without lastMessageId", async () => {
  await api.sendDirectMessage({ chatId, currentUser, text: "second", replyTo: { id: "legacy-reply", text: "legacy", userId: "someone", userName: "Someone" } });
  const docs = await assertSummary();
  await api.editDirectMessage(chatId, docs[0].id, "edited second");
  await assertSummary();
  await api.deleteDirectMessage(chatId, docs[0].id);
  await assertSummary();
  await api.deleteDirectMessage(chatId, docs[1].id);
  await assertSummary();
  // Old documents have no lastMessageId; this field is not needed to recover.
  const legacyChatId = [currentUser.userId, "legacy-bob"].sort().join("__");
  const peers = { [currentUser.userId]: currentUser, "legacy-bob": { userId: "legacy-bob", displayName: "Legacy Bob", email: "" } };
  await setDoc(doc(db, "directChats", legacyChatId), { memberIds: Object.keys(peers).sort(), memberProfiles: peers, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), lastMessageText: "", lastMessageAt: null, lastMessageSenderId: null });
  const messageRef = doc(db, "directChats", legacyChatId, "messages", "legacy-message");
  await setDoc(messageRef, { text: "old", userId: currentUser.userId, userName: currentUser.displayName, createdAt: serverTimestamp() });
  await api.editDirectMessage(legacyChatId, messageRef.id, "new");
  assert.equal((await getDoc(doc(db, "directChats", legacyChatId))).data().lastMessageText, "new");
});

test("concurrent send/edit/delete cannot leave an older summary over a newer message", async () => {
  for (let index = 0; index < 3; index += 1) {
    await api.sendDirectMessage({ chatId, currentUser, text: `before-${index}` });
    const before = await assertSummary();
    await Promise.all([
      api.sendDirectMessage({ chatId, currentUser, text: `concurrent-${index}` }),
      api.editDirectMessage(chatId, before[0].id, `edited-${index}`),
    ]);
    const after = await assertSummary();
    await Promise.all([
      api.sendDirectMessage({ chatId, currentUser, text: `after-delete-${index}` }),
      api.deleteDirectMessage(chatId, after[0].id),
    ]);
    await assertSummary();
  }
});
