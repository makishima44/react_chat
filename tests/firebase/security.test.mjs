import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, setLogLevel, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore";

const projectId = "demo-after-hours";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.GCLOUD_PROJECT !== projectId) {
  throw new Error("Tests require the isolated demo-after-hours emulator; use npm run test:firebase.");
}
setLogLevel("silent");
let environment;
const db = (uid) => uid ? environment.authenticatedContext(uid, { email: `${uid}@example.test` }).firestore() : environment.unauthenticatedContext().firestore();
const member = (uid, role = "member", joinedAt = serverTimestamp()) => ({ userId: uid, userName: uid, role, joinedAt });
const user = (uid) => ({ email: `${uid}@example.test`, emailLower: `${uid}@example.test`, displayName: uid, displayNameLower: uid, avatarId: "astronaut", searchPrefixes: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(), lastSeenAt: serverTimestamp() });
const room = () => ({ name: "Test room", createdBy: "alice", createdByName: "alice", createdAt: serverTimestamp(), category: "general", roles: { alice: "owner" }, members: { alice: member("alice", "owner") } });
const peer = (uid) => ({ userId: uid, displayName: uid, email: "", avatarId: "astronaut" });
const chat = () => ({ memberIds: ["alice", "bob"], memberProfiles: { alice: peer("alice"), bob: peer("bob") }, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), lastMessageText: "", lastMessageAt: null, lastMessageSenderId: null });
const message = (uid, direct = false) => ({ text: "hello", userId: uid, userName: uid, createdAt: serverTimestamp(), editedAt: null, replyTo: null, ...(direct ? {} : { user: uid, roomId: "room" }) });

before(async () => {
  environment = await initializeTestEnvironment({ projectId, firestore: { host: "127.0.0.1", port: 8080, rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8") } });
});
after(async () => { await environment?.cleanup(); });
beforeEach(async () => { await environment.clearFirestore(); });

async function seedRoom() {
  await assertSucceeds(setDoc(doc(db("alice"), "rooms/room"), room()));
}
async function seedChat() {
  await assertSucceeds(setDoc(doc(db("alice"), "directChats/alice__bob"), chat()));
}

test("anonymous access and undeclared collections are denied", async () => {
  for (const path of ["users/alice", "publicProfiles/alice", "rooms/room", "messages/message", "roomPresence/room_alice", "directChats/alice__bob", "directChats/alice__bob/messages/message", "admin/config"]) {
    await assertFails(getDoc(doc(db(), path)));
    await assertFails(setDoc(doc(db(), path), { role: "admin" }));
  }
  await assertFails(setDoc(doc(db("alice"), "admin/config"), { role: "admin" }));
});

test("private profiles are owner-only, validated on create and update", async () => {
  const alice = db("alice");
  const ref = doc(alice, "users/alice");
  await assertSucceeds(setDoc(ref, user("alice")));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, { avatarId: "cat" }));
  await assertFails(getDoc(doc(db("bob"), "users/alice")));
  await assertFails(getDocs(collection(db("bob"), "users")));
  await assertFails(setDoc(doc(alice, "users/bob"), user("bob")));
  await assertFails(updateDoc(ref, { role: "admin" }));
  await assertFails(updateDoc(ref, { email: "other@example.test", emailLower: "other@example.test" }));
  await assertFails(updateDoc(ref, { createdAt: Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(ref, { displayName: 123 }));
  await assertFails(updateDoc(ref, { searchPrefixes: [{ injected: true }] }));
  await assertFails(setDoc(doc(db("bob"), "users/bob"), { ...user("bob"), searchPrefixes: ["email-prefix"] }));
  await assertFails(setDoc(ref, { email: "alice@example.test" }));
});

test("directory supports nickname queries without exposing private profile fields", async () => {
  const ref = doc(db("alice"), "publicProfiles/alice");
  await assertSucceeds(setDoc(ref, { displayName: "alice", displayNameLower: "alice", avatarId: "cat" }));
  const result = await assertSucceeds(getDocs(query(collection(db("bob"), "publicProfiles"), orderBy("displayNameLower"))));
  assert.equal(result.size, 1);
  assert.equal(result.docs[0].data().email, undefined);
  await assertFails(updateDoc(ref, { email: "alice@example.test" }));
  await assertFails(updateDoc(doc(db("bob"), "publicProfiles/alice"), { displayName: "stolen" }));
  await assertFails(updateDoc(ref, { displayName: "x".repeat(255) }));
});

test("room creation cannot claim a different owner or pre-grant privileged members", async () => {
  await assertFails(setDoc(doc(db("bob"), "rooms/room"), room()));
  await assertFails(setDoc(doc(db("alice"), "rooms/room"), { ...room(), roles: { alice: "owner", bob: "moderator" } }));
  await assertFails(setDoc(doc(db("alice"), "rooms/room"), { ...room(), name: 12 }));
  await seedRoom();
  await assertSucceeds(getDocs(query(collection(db("bob"), "rooms"), orderBy("createdAt", "desc"))));
  await assertFails(updateDoc(doc(db("alice"), "rooms/room"), { createdBy: "bob" }));
  await assertFails(deleteDoc(doc(db("bob"), "rooms/room")));
});

test("self-join preserves roles; only original owner can promote another member", async () => {
  await seedRoom();
  const bob = doc(db("bob"), "rooms/room");
  await assertSucceeds(setDoc(bob, { roles: { bob: "member" }, members: { bob: member("bob") } }, { merge: true }));
  await assertFails(setDoc(bob, { roles: { bob: "moderator" }, members: { bob: member("bob", "moderator") } }, { merge: true }));
  await assertFails(setDoc(bob, { roles: { alice: "member" }, members: { alice: member("alice") } }, { merge: true }));
  await assertFails(setDoc(bob, { name: "Hijacked" }, { merge: true }));
  await assertSucceeds(setDoc(doc(db("alice"), "rooms/room"), { roleUpdate: { userId: "bob", role: "moderator" }, roles: { bob: "moderator" }, members: { bob: member("bob", "moderator") } }, { merge: true }));
  await assertFails(setDoc(bob, { roles: { bob: "owner" }, members: { bob: member("bob", "owner") } }, { merge: true }));
});

test("messages enforce membership, author identity, schema, size and timestamps", async () => {
  await seedRoom();
  const ref = doc(db("alice"), "messages/message");
  await assertFails(setDoc(doc(db("bob"), "messages/spoof"), message("alice")));
  await assertFails(setDoc(doc(db("bob"), "messages/unjoined"), message("bob")));
  await assertSucceeds(setDoc(ref, message("alice")));
  await assertSucceeds(getDocs(query(collection(db("alice"), "messages"), where("roomId", "==", "room"), orderBy("createdAt"))));
  await assertSucceeds(updateDoc(ref, { text: "edited", editedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { text: "x".repeat(10001), editedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { userId: "bob", editedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { createdAt: Timestamp.fromMillis(0), editedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db("bob"), "messages/message"), { text: "stolen", editedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db("alice"), "messages/orphan"), { ...message("alice"), roomId: "missing" }));
});

test("moderators may delete messages but cannot rewrite their authors or content", async () => {
  await seedRoom();
  await setDoc(doc(db("alice"), "messages/message"), message("alice"));
  await setDoc(doc(db("alice"), "rooms/room"), { roleUpdate: { userId: "bob", role: "moderator" }, roles: { bob: "moderator" }, members: { bob: member("bob", "moderator") } }, { merge: true });
  await assertFails(updateDoc(doc(db("bob"), "messages/message"), { text: "changed", editedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(db("bob"), "messages/message")));
});

test("legacy messages cannot use a display name as proof of ownership", async () => {
  await seedRoom();
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "messages/legacy"), { text: "old", user: "bob", roomId: "room", createdAt: Timestamp.now() });
  });
  await assertFails(updateDoc(doc(db("bob"), "messages/legacy"), { text: "stolen", editedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db("bob"), "messages/legacy")));
  await assertSucceeds(deleteDoc(doc(db("alice"), "messages/legacy")));
});

test("presence is scoped to the authenticated user and a real room", async () => {
  await seedRoom();
  const data = { roomId: "room", userId: "alice", userName: "alice", isOnline: true, isTyping: false, lastActiveAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db("alice"), "roomPresence/room_alice"), data));
  await assertFails(setDoc(doc(db("bob"), "roomPresence/room_alice"), data));
  await assertFails(setDoc(doc(db("alice"), "roomPresence/other_alice"), data));
  await assertFails(setDoc(doc(db("alice"), "roomPresence/missing_alice"), { ...data, roomId: "missing" }));
  await assertFails(updateDoc(doc(db("alice"), "roomPresence/room_alice"), { isOnline: "yes", lastActiveAt: serverTimestamp() }));
});

test("deterministic direct chats are private and cannot add or replace members", async () => {
  await assertSucceeds(getDoc(doc(db("alice"), "directChats/alice__bob")));
  await seedChat();
  await assertSucceeds(getDoc(doc(db("bob"), "directChats/alice__bob")));
  await assertFails(getDoc(doc(db("eve"), "directChats/alice__bob")));
  await assertSucceeds(getDocs(query(collection(db("alice"), "directChats"), where("memberIds", "array-contains", "alice"))));
  await assertFails(getDocs(collection(db("eve"), "directChats")));
  await assertFails(setDoc(doc(db("alice"), "directChats/random"), chat()));
  await assertFails(updateDoc(doc(db("alice"), "directChats/alice__bob"), { memberIds: ["alice", "eve"], updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db("alice"), "directChats/alice__bob"), { memberProfiles: { bob: { ...peer("bob"), displayName: "stolen" } }, updatedAt: serverTimestamp() }, { merge: true }));
});

test("direct messages reject outsiders, forged authors, schema pollution and orphans", async () => {
  await seedChat();
  const ref = doc(db("alice"), "directChats/alice__bob/messages/message");
  await assertSucceeds(setDoc(ref, message("alice", true)));
  await assertFails(getDoc(doc(db("eve"), "directChats/alice__bob/messages/message")));
  await assertFails(setDoc(doc(db("eve"), "directChats/alice__bob/messages/injected"), message("eve", true)));
  await assertFails(setDoc(doc(db("bob"), "directChats/alice__bob/messages/spoof"), message("alice", true)));
  await assertFails(setDoc(doc(db("alice"), "directChats/missing/messages/orphan"), message("alice", true)));
  await assertFails(updateDoc(ref, { role: "admin", editedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db("bob"), "directChats/alice__bob/messages/message")));
  await assertSucceeds(updateDoc(ref, { text: "edited", editedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(ref));
});

test("batch message and summary writes succeed together and roll back together", async () => {
  await seedChat();
  const alice = db("alice");
  const chatRef = doc(alice, "directChats/alice__bob");
  const ref = doc(alice, "directChats/alice__bob/messages/message");
  const batch = writeBatch(alice);
  batch.set(ref, message("alice", true));
  batch.update(chatRef, { lastMessageText: "hello", lastMessageAt: serverTimestamp(), lastMessageSenderId: "alice", updatedAt: serverTimestamp() });
  await assertSucceeds(batch.commit());
  assert.equal((await getDoc(chatRef)).data().lastMessageText, "hello");
  const failed = writeBatch(alice);
  const failedRef = doc(alice, "directChats/alice__bob/messages/failed");
  failed.set(failedRef, message("alice", true));
  failed.update(chatRef, { memberIds: ["alice", "eve"], updatedAt: serverTimestamp() });
  await assertFails(failed.commit());
  assert.equal((await getDoc(failedRef)).exists(), false);
});
