import type { MailContent } from "./templates";

export type BrevoConfig = { apiKey: string; sender: string; limit: number };
export type Delivery = { status: "accepted" | "temporary" | "failed" | "uncertain"; code?: number; provider?: string; retry?: number };

export async function sendBrevo(
  config: BrevoConfig, address: string, content: MailContent, id: string, request = fetch,
): Promise<Delivery> {
  try {
    const response = await request("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": config.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "DOL ZIKLUB", email: config.sender }, to: [{ email: address }],
        headers: { IdempotencyKey: id }, ...content,
      }),
      signal: AbortSignal.timeout(2500), redirect: "error",
    });
    if (response.ok) {
      const data = await response.json().catch(() => null) as { messageId?: string } | null;
      return { status: data?.messageId ? "accepted" : "uncertain", provider: data?.messageId, code: response.status };
    }
    if (response.status === 429) {
      const header = response.headers.get("retry-after");
      const retry = header && /^\d+$/.test(header) ? Number(header) : header ? (Date.parse(header) - Date.now()) / 1000 : 0;
      return { status: "temporary", code: 429, retry: Number.isFinite(retry) ? Math.max(0, Math.min(2_147_483_647, Math.ceil(retry))) : undefined };
    }
    if (response.status >= 500 || [408, 409].includes(response.status)) return { status: "uncertain", code: response.status };
    if (response.status === 400) {
      const data = await response.json().catch(() => null) as { code?: string } | null;
      if (data?.code === "duplicate_parameter") return { status: "uncertain", code: 400 };
    }
    return { status: "failed", code: response.status };
  } catch {
    return { status: "uncertain" };
  }
}
