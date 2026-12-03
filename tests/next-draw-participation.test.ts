import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { drawParticipationLabels, recentDrawFirst } from "../src/lib/draw-participation";

test("the four voting states are distinct and mixed editions sort numerically", () => {
  assert.deepEqual(Object.values(drawParticipationLabels), ["Oui", "Non", "En attente", "À confirmer"]);
  const draws = [{ draw_number: 9, type: "global" }, { draw_number: 10, type: "standard" }, { draw_number: 8, type: "standard" }];
  assert.deepEqual(draws.sort(recentDrawFirst).map(draw => draw.draw_number), [10, 9, 8]);
});

test("desktop and mobile use the same navigation order and the admin links are gated", () => {
  const header = readFileSync("src/components/site-header.tsx", "utf8");
  const tableur = readFileSync("src/components/tableur-board.tsx", "utf8");
  const links = header.slice(header.indexOf("const links ="), header.indexOf("] as const;"));
  assert.deepEqual([...links.matchAll(/"\s*,\s*"(\/[^"]*)"/g)].map(match => match[1]),
    ["/", "/tableur", "/albums", "/jukebox", "/membres", "/classements", "/memes", "/tribunal", "/mises-a-jour", "/idees"]);
  assert.match(header, /isAdmin && <Link[^>]*href="\/admin"[\s\S]*?href=\{accountHref\}/);
  assert.match(tableur, /visibleTabs = isAdmin \? \[\.\.\.tabs, adminTab, historyTab\] : tabs/);
  assert.match(tableur, /activeTab === "admin" && isAdmin && <AdminDraws/);
  assert.match(tableur, /activeTab === "history" && isAdmin && <AdminDrawHistory/);
});
