const endpoint = "/api/albums/reserve";

export class ReserveRequestError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

export async function reserveRequest<T>(body?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(endpoint, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new ReserveRequestError(result?.error ?? "La réserve est momentanément indisponible.", response.status);
  }
  return result as T;
}
