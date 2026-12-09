import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, updateProfile } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";

// Fixed local-only configuration. Never load .env or accept a cloud project ID.
const projectId = "demo-after-hours";
const password = "Local-only-123!";
for (const name of ["Alice", "Bob"]) {
  const app = initializeApp({ projectId, apiKey: "demo-after-hours-api-key", appId: "demo-after-hours" }, `seed-${name}`);
  try {
    const auth = getAuth(app);
    const db = getFirestore(app);
    connectAuthEmulator(auth, "http://127.0.0.1:9099");
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    const email = `${name.toLowerCase()}@example.test`;
    let credential;
    try { credential = await createUserWithEmailAndPassword(auth, email, password); }
    catch (error) {
      if (error.code !== "auth/email-already-in-use") throw error;
      credential = await signInWithEmailAndPassword(auth, email, password);
    }
    await updateProfile(credential.user, { displayName: name });
    const uid = credential.user.uid;
    const profileRef = doc(db, "users", uid);
    const existing = await getDoc(profileRef);
    const batch = writeBatch(db);
    batch.set(profileRef, { email, emailLower: email, displayName: name, displayNameLower: name.toLowerCase(), avatarId: "astronaut", searchPrefixes: [], createdAt: existing.data()?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp(), lastSeenAt: serverTimestamp() });
    batch.set(doc(db, "publicProfiles", uid), { displayName: name, displayNameLower: name.toLowerCase(), avatarId: "astronaut" });
    await batch.commit();
    if (name === "Alice") {
      const roomRef = doc(db, "rooms", "local-lobby");
      if (!(await getDoc(roomRef)).exists()) {
        await setDoc(roomRef, { name: "Local lobby", category: "general", description: "Emulator test data", createdBy: uid, createdByName: name, createdAt: serverTimestamp(), roles: { [uid]: "owner" }, members: { [uid]: { userId: uid, userName: name, role: "owner", joinedAt: serverTimestamp() } } });
      }
    }
    console.log(`Local test account ready: ${email}`);
  } finally { await deleteApp(app); }
}
console.log("Emulator-only password: Local-only-123!");
