import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { activeNavigationEntry, navigationGroups } from "../src/lib/site-navigation";
const page = readFileSync(new URL("../src/app/mises-a-jour/page.tsx", import.meta.url), "utf8");
const board = readFileSync(new URL("../src/components/updates-board.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

test("updates are a first-class destination in the main navigation", () => {
  const club = navigationGroups.find(group => group.id === "club");
  assert.ok(club?.entries.some(entry => entry.label === "Mises à jour" && entry.href === "/mises-a-jour"));
  assert.match(page, /className="updates-page__vinyl" aria-hidden="true"/);
});

test("the navigation highlights the exact section and the most specific route", () => {
  const entries = navigationGroups.flatMap(group => group.entries).filter(entry => !entry.assistanceOnly);
  assert.equal(activeNavigationEntry(entries, "/tableur", "donner-un-verdict"), "/tableur#donner-un-verdict");
  assert.equal(activeNavigationEntry(entries, "/tableur", ""), "/tableur#archives-tirages");
  assert.equal(activeNavigationEntry(entries, "/albums/reserve", ""), "/albums/reserve");
  assert.equal(activeNavigationEntry(entries, "/albums/un-album", ""), "/albums");
});

test("update filters and sections use clear visual emoji cues", () => {
  assert.match(board, /\\u\{1F4DA\} Tout/);
  assert.match(board, /\\u\{2728\} Nouveautés/);
  assert.match(board, /\\u\{1F6E0\}\\u\{FE0F\} Corrections/);
  assert.match(board, /\\u\{1F680\} Améliorations/);
});

test("the masthead vinyl has grooves, a red label and a spindle hole", () => {
  assert.match(css, /\.updates-page__vinyl \{[^}]*repeating-radial-gradient/);
  assert.match(css, /\.updates-page__vinyl::before \{[^}]*background:var\(--red\)/);
  assert.match(css, /\.updates-page__vinyl::after \{[^}]*background:var\(--paper\)/);
});

test("only the newest update automatically receives the current-version shimmer", () => {
  assert.match(board, /const latestUpdateId = updates\[0\]\?\.id/);
  assert.match(board, /update\.id === latestUpdateId \? " update-card--current"/);
  assert.match(board, /aria-current=\{update\.id === latestUpdateId/);
  assert.match(board, />Version actuelle</);
  assert.match(css, /\.update-card--current \.update-card__meta::after/);
  assert.match(css, /animation:update-current-shimmer 3\.4s ease-in-out infinite/);
  assert.match(css, /@keyframes update-current-shimmer/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)[^}]*\.update-card--current/);
});
