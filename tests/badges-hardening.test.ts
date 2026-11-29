import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolve } from "node:path";

const migration = readFileSync(resolve("supabase/migrations/20260801194623_harden_public_badge_display.sql"), "utf8");
const detailMigration = readFileSync(resolve("supabase/migrations/20261129172936_add_badge_detail_copy.sql"), "utf8");

test("public equipped badges use an RLS-backed invoker function", () => {
  assert.match(migration, /get_public_equipped_badges[\s\S]*security invoker/);
  assert.doesNotMatch(migration, /get_public_equipped_badges[\s\S]*join private\.badge_definitions/);
  assert.match(migration, /from public\.participant_badge_slots equipped/);
});

test("secret metadata becomes public only when its owner equips the badge", () => {
  assert.match(migration, /select \* into definition from private\.badge_definitions/);
  assert.match(migration, /participant_badge_slots\(participant_id,slot,badge_key,name,description,image_path,rarity\)/);
  assert.match(migration, /claimed_at is not null/);
});

test("badge reads use one ownership-or-admin RLS policy", () => {
  assert.match(migration, /participant_id=\(select auth\.uid\(\)\) or \(select private\.is_member_admin\(\)\)/);
});

test("badge details keep locked secrets masked and expose only equipped metadata publicly", () => {
  assert.match(detailMigration, /'narrative',case when definition\.is_secret and earned\.badge_key is null then null else definition\.narrative end/);
  assert.match(detailMigration, /'description',case when definition\.is_secret and earned\.badge_key is null then 'Condition secrète\.'/);
  const publicRead = detailMigration.slice(detailMigration.indexOf("create function public.get_public_equipped_badges"));
  assert.match(publicRead, /security invoker/);
  assert.match(publicRead, /from public\.participant_badge_slots equipped/);
  assert.doesNotMatch(publicRead, /unlocked_at|claimed_at|private\.badge_definitions/);
});

test("French badge copy covers every badge and follows the existing engine", () => {
  const rows = [...detailMigration.matchAll(/^  \('(b\d{2})', '([^']+)', '([^']+)'\)/gm)];
  assert.equal(new Set(rows.map((row) => row[1])).size, 29);
  assert.ok(rows.every((row) => row[2] !== row[3]));
  assert.doesNotMatch(detailMigration, /faire noter/i);
  assert.match(detailMigration, /'b18', 'Attribuer la note de 5\/5 dans 3 avis\.'/);
  assert.match(detailMigration, /'b24', 'Réussir pour la première fois l’objectif du mini-jeu Wheely/);
  assert.match(detailMigration, /'b27', 'Publier un avis officiel dans les 24 heures/);
  assert.match(detailMigration, /'b29', '[^']*au moins 30 jours/);
});
