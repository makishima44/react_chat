import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const useEmulators = import.meta.env.VITE_FIREBASE_USE_EMULATORS === "true";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const missingVariables = Object.entries(firebaseConfig)
  .filter(([, value]) => typeof value !== "string" || !value.trim())
  .map(([key]) => key);

if (missingVariables.length > 0) {
  throw new Error(`Missing Firebase configuration: ${missingVariables.join(", ")}. See .env.example.`);
}

if (useEmulators && (!import.meta.env.DEV || !firebaseConfig.projectId.startsWith("demo-"))) {
  throw new Error("Firebase emulators require a development build and a demo-* project ID.");
}

if (!useEmulators && firebaseConfig.projectId.startsWith("demo-")) {
  throw new Error("A demo-* Firebase project must use the local emulators.");
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Vite retains these instances during HMR. Connect each instance only once,
// before any authentication or Firestore operation can start.
if (useEmulators && !import.meta.hot?.data.emulatorsConnected) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  if (import.meta.hot) import.meta.hot.data.emulatorsConnected = true;
}

export { db, auth };
