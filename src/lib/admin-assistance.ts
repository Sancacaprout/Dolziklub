import "server-only";

import { createHash, randomBytes } from "node:crypto";

export const assistancePath = "/admin/assistance";
const secure = process.env.NODE_ENV === "production";
export const assistanceCookie = secure ? "__Secure-dol-assistance" : "dol-assistance";
export const assistanceCookieOptions = {
  path: assistancePath,
  httpOnly: true,
  secure,
  sameSite: "strict",
  maxAge: 30 * 60,
} as const;

export function createAssistanceToken() {
  return randomBytes(32).toString("base64url");
}

export function assistanceHash(token: string | undefined) {
  return token && /^[a-zA-Z0-9_-]{43}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}

export function isAssistanceSameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
