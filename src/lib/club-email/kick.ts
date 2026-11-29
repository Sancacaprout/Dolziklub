export function dispatchClubEmail() {
  void fetch("/api/club-email/dispatch", { method: "POST", keepalive: true }).catch(() => null);
}
