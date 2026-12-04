import assert from "node:assert/strict";
import test from "node:test";
import { closedJukeboxDraftTargets, createReviewDraft, draftFingerprint, draftKeys, reviewDraftFields, type DraftSnapshot } from "../src/lib/review-drafts";

const blank = reviewDraftFields();
const savedFields = { ...blank, reviewTitle: "Titre", review: "ligne 1\nligne 2", rating: "0", bestTrack: "Piste A", worstTrack: "Piste B" };
const target = { family: "classic" as const, id: "tirage-42-ligne-2" };
const keys = draftKeys("member-a", target, "new");
let revision = 0;
const memory = (items = new Map<string, string>()) => ({
  items,
  getItem: (key: string) => items.get(key) ?? null,
  setItem: (key: string, value: string) => { items.set(key, value); },
  removeItem: (key: string) => { items.delete(key); },
});
function mount(storage = memory(), current = blank, pair = keys) {
  let snapshot: DraftSnapshot<typeof blank> | undefined;
  const draft = createReviewDraft({ storage, keys: pair, initial: current,
    base: draftFingerprint(current), announce: state => { snapshot = state; },
    changed: () => undefined, makeRevision: () => String(++revision) });
  return { draft, state: () => snapshot! };
}

test("flushes before the debounce and restores multiline text, exact zero and tracks", () => {
  const storage = memory();
  const first = mount(storage);
  assert.equal(storage.items.size, 0);
  first.draft.input(savedFields);
  assert.equal(first.state().status, "pending");
  first.draft.dispose();
  const second = mount(storage);
  assert.deepEqual(second.state().fields, savedFields);
  assert.equal(second.state().status, "restored");
  second.draft.discard();
  assert.deepEqual(second.state().fields, blank);
  assert.equal(storage.items.size, 0);
});

test("separates users, modes and assignments of the same album", () => {
  assert.notEqual(keys[0], keys[1]);
  const storage = memory();
  const first = mount(storage);
  first.draft.input(savedFields);
  first.draft.dispose();
  for (const pair of [draftKeys("member-b", target, "new"), draftKeys("member-a", { ...target, id: "tirage-43-ligne-2" }, "new"),
    draftKeys("member-a", { ...target, family: "global" }, "new")]) {
    assert.deepEqual(mount(storage, blank, pair).state().fields, blank);
  }
  const editing = mount(storage, { ...blank, review: "Déjà publié" }, draftKeys("member-a", target, "edit"));
  assert.equal(editing.state().status, "changed");
  assert.equal(editing.draft.canPublish(), false);
  editing.draft.acceptBase();
  assert.equal(editing.draft.canPublish(), true);
  assert.deepEqual(editing.state().fields, savedFields);
  assert.equal(storage.items.has(keys[1]), true);
  assert.equal(storage.items.has(keys[0]), false);
});

test("failed publication is retained; a confirmed submission clears only its revision", () => {
  const storage = memory();
  const first = mount(storage);
  first.draft.input(savedFields);
  const oldConfirmation = first.draft.confirmPublication();
  assert.deepEqual(mount(storage).state().fields, savedFields);
  const second = mount(storage);
  second.draft.input({ ...savedFields, review: "Nouvelle version" });
  second.draft.flush();
  oldConfirmation();
  assert.equal(mount(storage).state().fields.review, "Nouvelle version");
  const final = mount(storage);
  final.draft.confirmPublication()();
  assert.equal(storage.items.size, 0);
  final.draft.dispose();
  assert.equal(storage.items.size, 0);
});

test("divergent tabs require an explicit choice and keep both texts until then", () => {
  const storage = memory();
  const first = mount(storage);
  const second = mount(storage);
  first.draft.input(savedFields);
  second.draft.input({ ...savedFields, review: "Autre version" });
  second.draft.flush();
  assert.equal(first.draft.flush(), false);
  assert.equal(first.state().status, "conflict");
  assert.deepEqual(first.state().fields, savedFields);
  assert.equal(mount(storage).state().fields.review, "Autre version");
  first.draft.resolveStorage(true);
  assert.deepEqual(mount(storage).state().fields, savedFields);
  second.draft.externalChange();
  assert.deepEqual(second.state().fields, savedFields);
});

test("handles quota errors, retries and ignores malformed local records", () => {
  const storage = memory(new Map([[keys[0], "invalid"]]));
  let blocked = true;
  const session = mount({ ...storage, setItem(key, value) {
    if (blocked) throw new Error("QuotaExceededError");
    storage.setItem(key, value);
  } });
  assert.deepEqual(session.state().fields, blank);
  session.draft.input(savedFields);
  assert.equal(session.draft.flush(), false);
  assert.equal(session.state().status, "error");
  assert.deepEqual(session.state().fields, savedFields);
  blocked = false;
  assert.equal(session.draft.flush(), true);
  assert.equal(session.state().status, "saved");
});

test("only closes after a confirmed server deadline and never resurrects on unmount", () => {
  const archived = [{ id: "one", state: "booked", end: "2026-12-04T20:00:00Z" }];
  assert.deepEqual(closedJukeboxDraftTargets({ now: "unknown", archive: archived }), []);
  assert.deepEqual(closedJukeboxDraftTargets({ now: "2026-12-04T19:59:59Z", archive: archived }), []);
  assert.deepEqual(closedJukeboxDraftTargets({ now: "2026-12-04T20:00:00Z", archive: archived }), [{ family: "jukebox", id: "one" }]);
  const storage = memory();
  const form = mount(storage);
  form.draft.input(savedFields);
  form.draft.close();
  form.draft.dispose();
  assert.equal(storage.items.size, 0);
});
