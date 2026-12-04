import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { getAdminAccess } from "@/lib/admin-access";
import { assistanceCookie, assistanceHash } from "@/lib/admin-assistance";

export type AssistanceIdentity = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  expiresAt: string;
  session: string;
};

export type AssistanceNotice = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
};

export const getAssistanceContext = cache(async () => {
  const hash = assistanceHash((await cookies()).get(assistanceCookie)?.value);
  if (!hash) return null;
  const access = await getAdminAccess({ allowAssistance: true });
  if (access.status !== "admin") return null;
  const read = async (section: string) => {
    const { data, error } = await access.client.rpc("member_assistance_projection",
      { p_token_hash: hash, p_section: section }, { get: true });
    if (error || data == null) return null;
    return data;
  };
  const identity = await read("identity");
  if (!identity) return null;
  const { avatarPath, ...target } = identity;
  return { target: {
    ...target,
    avatarUrl: typeof avatarPath === "string" ? access.client.storage.from("member-avatars").getPublicUrl(avatarPath).data.publicUrl : null,
  } as AssistanceIdentity, read };
});
