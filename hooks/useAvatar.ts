import { useUser } from "@auth0/nextjs-auth0/client";
import { resolveAvatar } from "../helpers/avatar";
import type { AvatarChoice } from "../types";
import { useUserDoc } from "./useUserDoc";

/**
 * The signed-in person's avatar: what they picked in Settings, or the one
 * derived from their user id. Null until we know who they are.
 */
export function useAvatar(): AvatarChoice | null {
  const { user } = useUser();
  const { userDoc } = useUserDoc();
  if (!user?.sub) return null;
  return resolveAvatar(userDoc?.avatar, user.sub);
}
