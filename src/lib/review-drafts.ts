export type DraftFamily = "classic" | "global" | "archive" | "extra" | "bonus" | "jukebox";
export type DraftTarget = { family: DraftFamily; id: string };
export type DraftFields = Record<string, string>;
type DraftMode = "new" | "edit";
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type SavedDraft = { v: 1; revision: string; parent: string | null; updatedAt: number; base: string; fields: DraftFields };
type StoredDraft = SavedDraft & { key: string };
export type DraftStatus = "idle" | "pending" | "saved" | "restored" | "error" | "conflict" | "changed";
export type DraftSnapshot<T> = { fields: T; status: DraftStatus; hasDraft: boolean };

export function draftKeys(member: string, target: DraftTarget, mode: DraftMode) {
  const prefix = `dolziklub:review-draft:v1:${encodeURIComponent(member)}:${target.family}:${encodeURIComponent(target.id)}:`;
  return [prefix + mode, prefix + (mode === "new" ? "edit" : "new")] as const;
}

export function draftFingerprint(fields: DraftFields, version = "") {
  const value = JSON.stringify([version, Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))]);
  let a = 0x811c9dc5, b = 0x1505;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 0x01000193);
    b = Math.imul(b, 33) ^ value.charCodeAt(i);
  }
  return `${value.length}-${a >>> 0}-${b >>> 0}`;
}

function readDraft(storage: DraftStorage, key: string, template: DraftFields): StoredDraft | null {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  try {
    if (raw.length > 60_000) throw new Error();
    const entry = JSON.parse(raw) as SavedDraft;
    if (entry.v !== 1 || typeof entry.revision !== "string" || (entry.parent !== null && typeof entry.parent !== "string") || !Number.isFinite(entry.updatedAt) ||
        typeof entry.base !== "string" || !entry.fields || typeof entry.fields !== "object" ||
        Object.keys(entry.fields).length !== Object.keys(template).length ||
        !Object.keys(template).every(field => Object.hasOwn(entry.fields, field) && typeof entry.fields[field] === "string")) {
      throw new Error();
    }
    return { ...entry, key };
  } catch {
    // Invalid local records are ignored. They can be replaced by a valid draft.
    return null;
  }
}

export function createReviewDraft<T extends DraftFields>({
  storage, keys, initial, base, announce, changed, makeRevision,
}: {
  storage: DraftStorage; keys: readonly [string, string]; initial: T; base: string;
  announce: (snapshot: DraftSnapshot<T>) => void;
  changed: (key: string) => void; makeRevision: () => string;
}) {
  let defaults = initial;
  let latest = initial;
  let baseline = base;
  let latestBase = base;
  let previous: StoredDraft | null = null;
  let dirty = false;
  let conflict = false;
  let closed = false;
  let mounted = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let status: DraftStatus = "idle";
  const read = () => readDraft(storage, keys[0], defaults) ?? readDraft(storage, keys[1], defaults);
  const same = (left: StoredDraft | null, right: StoredDraft | null) =>
    left?.key === right?.key && left?.revision === right?.revision;
  const say = (next: DraftStatus) => {
    status = next;
    if (mounted) announce({ fields: latest, status, hasDraft: !!previous || dirty });
  };
  const cancel = () => clearTimeout(timer);
  const adopt = (entry: StoredDraft | null, label: DraftStatus) => {
    previous = entry;
    latest = entry ? entry.fields as T : defaults;
    latestBase = entry?.base ?? baseline;
    dirty = false;
    conflict = false;
    say(entry && entry.base !== baseline ? "changed" : label);
  };
  try { const entry = read(); adopt(entry, entry ? "restored" : "idle"); }
  catch { say("error"); }

  function flush() {
    cancel();
    if (closed || !dirty || conflict) return !dirty;
    try {
      if (!same(read(), previous)) {
        conflict = true;
        say("conflict");
        return false;
      }
      const entry: SavedDraft = { v: 1, revision: makeRevision(), parent: previous?.revision ?? null, updatedAt: Date.now(), base: latestBase, fields: latest };
      storage.setItem(keys[0], JSON.stringify(entry));
      const alternate = previous?.key === keys[1] && readDraft(storage, keys[1], defaults)?.revision === previous.revision;
      previous = { ...entry, key: keys[0] };
      dirty = false;
      if (alternate) {
        try { storage.removeItem(keys[1]); changed(keys[1]); } catch { /* The new copy is already stored. */ }
      }
      changed(keys[0]);
      say(latestBase === baseline ? "saved" : "changed");
      return true;
    } catch { say("error"); return false; }
  }

  return {
    keys,
    changeField<K extends keyof T>(field: K, value: T[K]) {
      this.input({ ...latest, [field]: value });
    },
    value() { return latest; },
    canPublish() { return !closed && !conflict && latestBase === baseline; },
    input(next: T) {
      if (closed || draftFingerprint(next) === draftFingerprint(latest)) return;
      latest = next;
      dirty = true;
      cancel();
      if (!previous && !conflict && latestBase === baseline && draftFingerprint(latest) === draftFingerprint(defaults)) {
        dirty = false;
        say("idle");
        return;
      }
      if (!conflict) timer = setTimeout(flush, 950);
      say(conflict ? "conflict" : latestBase !== baseline ? "changed" : "pending");
    },
    rebase(next: T, stamp: string, publicationCheck = false) {
      if (baseline === stamp || closed) return;
      defaults = next;
      baseline = stamp;
      if (publicationCheck) dirty = true;
      if (!previous && !dirty) { latest = next; latestBase = stamp; }
      say(conflict ? "conflict" : latestBase !== baseline ? "changed" : status);
    },
    flush,
    externalChange() {
      if (closed) return;
      try {
        const entry = read();
        if (same(entry, previous)) return;
        const divergent = entry && previous && entry.parent !== previous.revision &&
          draftFingerprint(latest) !== draftFingerprint(entry.fields);
        if (dirty || conflict || divergent) { cancel(); conflict = true; dirty = true; say("conflict"); }
        else adopt(entry, entry ? "restored" : "idle");
      } catch { say("error"); }
    },
    resolveStorage(keep: boolean) {
      try {
        const entry = read();
        if (!keep) { adopt(entry, entry ? "restored" : "idle"); return; }
        previous = entry;
        conflict = false;
        dirty = true;
        flush();
      } catch { say("error"); }
    },
    acceptBase() {
      latestBase = baseline;
      dirty = true;
      flush();
    },
    discard() {
      cancel();
      try {
        const entry = read();
        if (!same(entry, previous)) { conflict = true; say("conflict"); return; }
        if (entry) { storage.removeItem(entry.key); changed(entry.key); }
        adopt(null, "idle");
      } catch { say("error"); }
    },
    confirmPublication() {
      flush();
      const sent = latest;
      const saved = previous;
      const hadConflict = conflict;
      return () => {
        if (latest !== sent || hadConflict) return;
        cancel();
        try {
          const entry = read();
          if (same(entry, saved) && entry) {
            storage.removeItem(entry.key);
            changed(entry.key);
          }
          if (same(entry, saved)) {
            previous = null;
            dirty = false;
            conflict = false;
            say("idle");
          }
        } catch { say("error"); }
      };
    },
    close() {
      closed = true;
      cancel();
      dirty = false;
      previous = null;
      latest = defaults;
      say("idle");
    },
    dispose() {
      mounted = false;
      flush();
    },
  };
}

export function closedJukeboxDraftTargets(snapshot: { now: string; archive: { id: string; state: string; end: string }[] }): DraftTarget[] {
  const now = Date.parse(snapshot.now);
  if (!Number.isFinite(now)) return [];
  return snapshot.archive.filter(row => row.state === "withdrawn" || Date.parse(row.end) <= now)
    .map(row => ({ family: "jukebox", id: row.id }));
}

export function reviewDraftFields(review?: {
  review_title?: string | null; review?: string | null; rating?: string | number | null;
  best_track?: string | null; worst_track?: string | null;
}) {
  return {
    reviewTitle: review?.review_title ?? "", review: review?.review ?? "",
    rating: String(review?.rating ?? ""), bestTrack: review?.best_track ?? "", worstTrack: review?.worst_track ?? "",
  };
}
