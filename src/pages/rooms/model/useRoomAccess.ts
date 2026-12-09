import { useState } from "react";
import { doc, FieldPath, serverTimestamp, updateDoc } from "firebase/firestore";
import { NavigateFunction } from "react-router-dom";

import type { Room } from "@/entities/room/model/types";
import { db } from "@/shared/api/firebase/firebaseConfig";
import { useAppPreferences } from "@/shared/model/preferences";

type UseRoomAccessParams = {
  navigate: NavigateFunction;
  currentUserId: string;
  currentUserName: string;
  clearDeleteError?: () => void;
};

export const useRoomAccess = ({ navigate, currentUserId, currentUserName, clearDeleteError }: UseRoomAccessParams) => {
  const [accessTarget, setAccessTarget] = useState<Room | null>(null);
  const [accessPassword, setAccessPassword] = useState("");
  const [accessError, setAccessError] = useState("");
  const { t } = useAppPreferences();

  const handleOpenRoom = (roomId: string, room?: Room) => {
    if (clearDeleteError) clearDeleteError();
    if (accessError) setAccessError("");
    const alreadyJoined = Boolean(room?.members?.[currentUserId]) || room?.createdBy === currentUserId;
    if (room?.password && !alreadyJoined) {
      setAccessTarget(room);
      setAccessPassword("");
      return;
    }
    navigate(`/chat/${roomId}`);
  };

  const handleAccessPasswordChange = (value: string) => {
    setAccessPassword(value);
    if (accessError) setAccessError("");
  };

  const handleCloseAccessModal = () => {
    setAccessTarget(null);
    setAccessPassword("");
    setAccessError("");
  };

  const joinRoom = async (room: Room) => {
    const role = room.roles?.[currentUserId] ?? room.members?.[currentUserId]?.role ?? (room.createdBy === currentUserId ? "owner" : "member");
    await updateDoc(
      doc(db, "rooms", room.id),
      new FieldPath("roles", currentUserId), role,
      new FieldPath("members", currentUserId), {
        userId: currentUserId,
        userName: currentUserName,
        role,
        joinedAt: room.members?.[currentUserId]?.joinedAt ?? serverTimestamp(),
      },
    );
  };

  const handleConfirmAccess = async () => {
    if (!accessTarget) return;
    const trimmed = accessPassword.trim();
    if (!trimmed) {
      setAccessError(t("roomAccessPasswordRequired"));
      return;
    }
    if (trimmed !== (accessTarget.password ?? "")) {
      setAccessError(t("roomAccessPasswordInvalid"));
      return;
    }
    const targetId = accessTarget.id;
    try {
      await joinRoom(accessTarget);
      handleCloseAccessModal();
      navigate(`/chat/${targetId}`);
    } catch {
      setAccessError(t("roomAccessFailed"));
    }
  };

  return {
    accessTarget,
    accessPassword,
    accessError,
    handleAccessPasswordChange,
    handleOpenRoom,
    handleCloseAccessModal,
    handleConfirmAccess,
    setAccessError,
  };
};
