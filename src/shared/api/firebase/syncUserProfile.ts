import type { User } from "firebase/auth";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

import { db } from "./firebaseConfig";
import { DEFAULT_AVATAR_ID, isAvatarId } from "@/entities/user/model/avatarOptions";

export const syncUserProfile = async (user: User) => {
  const email = user.email?.trim() ?? "";
  const displayName = user.displayName?.trim() || email || "anonymous@node";
  const userRef = doc(db, "users", user.uid);
  await runTransaction(db, async (transaction) => {
    const existingProfile = await transaction.get(userRef);
    const existingAvatar = existingProfile.data()?.avatarId;
    const avatarId = isAvatarId(existingAvatar) ? existingAvatar : DEFAULT_AVATAR_ID;
    transaction.set(
      userRef,
      {
        email,
        emailLower: email.toLocaleLowerCase(),
        displayName,
        displayNameLower: displayName.toLocaleLowerCase(),
        avatarId,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdAt: existingProfile.exists() ? existingProfile.data().createdAt ?? serverTimestamp() : serverTimestamp(),
      },
      { merge: true },
    );
    // The searchable directory contains only deliberately public identity fields.
    // Do not fall back to email when a user has not selected a nickname yet.
    const publicName = user.displayName?.trim() || `user-${user.uid.slice(0, 8)}`;
    transaction.set(doc(db, "publicProfiles", user.uid), {
      displayName: publicName,
      displayNameLower: publicName.toLocaleLowerCase(),
      avatarId,
    });
  });
};
