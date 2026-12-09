import { collection, doc, endAt, getDocFromServer, getDocs, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, startAt, Timestamp, writeBatch } from "firebase/firestore";

import type { DirectChatMemberProfile } from "@/entities/direct-chat/model/types";
import type { PublicUserProfile } from "@/entities/user/model/types";
import { db } from "./firebaseConfig";
import { normalizeSearchQuery } from "@/shared/lib/searchPrefixes";

const buildDirectChatId = (leftUserId: string, rightUserId: string) => [leftUserId, rightUserId].sort().join("__");

export const searchUserProfiles = async (searchValue: string, currentUserId: string) => {
  const normalizedQuery = normalizeSearchQuery(searchValue);
  if (normalizedQuery.length < 2) return [] as PublicUserProfile[];

  const snapshot = await getDocs(query(
    collection(db, "publicProfiles"),
    orderBy("displayNameLower"),
    startAt(normalizedQuery),
    endAt(`${normalizedQuery}\uf8ff`),
    limit(20),
  ));
  const profiles: PublicUserProfile[] = [];
  snapshot.docs.forEach((entry) => {
    const data = entry.data();
    if (typeof data.displayName !== "string" || typeof data.displayNameLower !== "string") return;
    profiles.push({
      id: entry.id,
      displayName: data.displayName,
      displayNameLower: data.displayNameLower,
      ...(typeof data.avatarId === "string" ? { avatarId: data.avatarId } : {}),
    });
  });

  return profiles
    .filter((profile) => profile.id !== currentUserId)
    .sort((left, right) => left.displayNameLower.localeCompare(right.displayNameLower))
    .slice(0, 12);
};

export const getOrCreateDirectChat = async (currentUser: DirectChatMemberProfile, targetUser: DirectChatMemberProfile) => {
  const chatId = buildDirectChatId(currentUser.userId, targetUser.userId);
  const chatRef = doc(db, "directChats", chatId);
  if (currentUser.userId === targetUser.userId) throw new Error("A direct chat requires two distinct users.");
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(chatRef);
    if (existing.exists()) return;
    transaction.set(chatRef, {
      memberIds: [currentUser.userId, targetUser.userId].sort(),
      memberProfiles: {
        [currentUser.userId]: currentUser,
        [targetUser.userId]: targetUser,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastMessageText: "",
      lastMessageAt: null,
      lastMessageSenderId: null,
    });
  });

  return chatId;
};

type SendDirectMessageParams = {
  chatId: string;
  currentUser: DirectChatMemberProfile;
  text: string;
  replyTo?: {
    id: string;
    text: string;
    userId: string;
    userName: string;
    avatarId?: string;
  } | null;
};

export const sendDirectMessage = async ({ chatId, currentUser, text, replyTo }: SendDirectMessageParams) => {
  const trimmed = text.trim();
  if (!trimmed) return;

  const chatRef = doc(db, "directChats", chatId);
  const messagesRef = collection(chatRef, "messages");
  const messageRef = doc(messagesRef);

  const batch = writeBatch(db);
  batch.set(messageRef, {
    text: trimmed,
    createdAt: serverTimestamp(),
    editedAt: null,
    userId: currentUser.userId,
    userName: currentUser.displayName,
    ...(currentUser.avatarId ? { avatarId: currentUser.avatarId } : {}),
    replyTo: replyTo ? {
      id: replyTo.id,
      text: replyTo.text,
      userId: replyTo.userId,
      userName: replyTo.userName,
      ...(replyTo.avatarId ? { avatarId: replyTo.avatarId } : {}),
    } : null,
  });

  batch.set(
    chatRef,
    {
      memberProfiles: {
        [currentUser.userId]: currentUser,
      },
      updatedAt: serverTimestamp(),
      lastMessageText: trimmed,
      lastMessageAt: serverTimestamp(),
      lastMessageSenderId: currentUser.userId,
      lastMessageId: messageRef.id,
    },
    { merge: true },
  );
  await batch.commit();
};

const changeDirectMessage = async (chatId: string, messageId: string, text?: string) => {
  const chatRef = doc(db, "directChats", chatId);
  const targetRef = doc(chatRef, "messages", messageId);
  const deleting = text === undefined;

  // Web transactions cannot query a collection. Read bounded candidates first,
  // then verify the parent version inside the transaction. Every send/edit/delete
  // advances updatedAt; retry the query if another operation changed the chat.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const before = await getDocFromServer(chatRef);
    if (!before.exists()) throw new Error("Direct chat does not exist.");
    const candidates = await getDocsFromServer(query(
      collection(chatRef, "messages"), orderBy("createdAt", "desc"), limit(2),
    ));
    const latestRef = candidates.docs.find((entry) => !deleting || entry.id !== messageId)?.ref;

    const committed = await runTransaction(db, async (transaction) => {
      const current = await transaction.get(chatRef);
      const target = await transaction.get(targetRef);
      const latest = latestRef ? await transaction.get(latestRef) : null;
      const beforeVersion = before.data()?.updatedAt;
      const currentVersion = current.data()?.updatedAt;
      const sameVersion = beforeVersion instanceof Timestamp && currentVersion instanceof Timestamp
        ? beforeVersion.isEqual(currentVersion)
        : beforeVersion === currentVersion;
      if (!current.exists() || !sameVersion) return false;
      if (!target.exists()) throw new Error("Direct message does not exist.");
      if (latestRef && !latest?.exists()) return false;

      const data = latest?.data();
      if (data && (typeof data.text !== "string" || typeof data.userId !== "string" || !(data.createdAt instanceof Timestamp))) {
        throw new Error("Invalid direct message summary source.");
      }
      if (deleting) transaction.delete(targetRef);
      else transaction.update(targetRef, { text, editedAt: serverTimestamp() });
      transaction.update(chatRef, {
        updatedAt: serverTimestamp(),
        lastMessageId: latest?.id ?? null,
        lastMessageText: latest?.id === messageId && !deleting ? text : data?.text ?? "",
        lastMessageAt: data?.createdAt ?? null,
        lastMessageSenderId: data?.userId ?? null,
      });
      return true;
    });
    if (committed) return;
  }
  throw new Error("Direct chat changed repeatedly. Retry the operation.");
};

export const editDirectMessage = async (chatId: string, messageId: string, text: string) => {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("A message cannot be empty.");
  await changeDirectMessage(chatId, messageId, trimmed);
};

export const deleteDirectMessage = (chatId: string, messageId: string) => changeDirectMessage(chatId, messageId);
