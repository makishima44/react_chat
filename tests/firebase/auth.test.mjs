import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, writeBatch } from "firebase/firestore";

if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" || process.env.GCLOUD_PROJECT !== "demo-after-hours") {
  throw new Error("Auth tests require the local demo-after-hours emulator.");
}

test("real Auth SDK registers, signs out, rejects a bad password and signs in; ID token authorizes Firestore", async () => {
  const app = initializeApp({ projectId: "demo-after-hours", apiKey: "demo-after-hours-api-key", appId: "test" }, "auth-integration");
  try {
    const auth = getAuth(app);
    const db = getFirestore(app);
    connectAuthEmulator(auth, "http://127.0.0.1:9099");
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    const email = `auth-${Date.now()}@example.test`;
    const password = "Local-only-123!";
    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    const uid = user.uid;
    const batch = writeBatch(db);
    batch.set(doc(db, "users", uid), { email, emailLower: email, displayName: "Local user", displayNameLower: "local user", avatarId: "cat", searchPrefixes: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(), lastSeenAt: serverTimestamp() });
    batch.set(doc(db, "publicProfiles", uid), { displayName: "Local user", displayNameLower: "local user", avatarId: "cat" });
    await batch.commit();
    assert.equal((await getDoc(doc(db, "users", uid))).data().email, email);
    await signOut(auth);
    assert.equal(auth.currentUser, null);
    await assert.rejects(signInWithEmailAndPassword(auth, email, "incorrect-password"), (error) => ["auth/wrong-password", "auth/invalid-credential"].includes(error.code));
    assert.equal((await signInWithEmailAndPassword(auth, email, password)).user.uid, uid);
  } finally { await deleteApp(app); }
});
