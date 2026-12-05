import assert from "node:assert/strict";
import test from "node:test";
import { ratingColor, ratingInk, ratingLuminance, ratingPreviewScores, ratingStyle } from "../src/lib/rating-color";

test("retains the original palette and distinguishes zero from a missing score", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(score => ratingColor(score)),
    ["#EF4444", "#F97316", "#F59E0B", "#EAB308", "#84CC16", "#22C55E"]);
  assert.equal(ratingColor(2.5), "#F0A90A");
  for (const empty of [null, undefined, NaN]) {
    assert.equal(ratingColor(empty), undefined);
    assert.equal(ratingStyle(empty), undefined);
  }
});

test("interpolates the accessible palette across the neutral midpoint without rounding the score", () => {
  assert.deepEqual(ratingPreviewScores.map(score => ratingColor(score, true)),
    ["#B45309", "#D97706", "#FBBF24", "#E5E7EB", "#BFDBFE", "#60A5FA", "#1D4ED8"]);
  assert.equal(ratingColor(2.75, true), "#D2E1F5");
  assert.equal(ratingColor(4.37, true), "#4785ED");
});

test("chooses text with at least 4.5:1 contrast throughout the accessible palette", () => {
  for (let hundredth = 0; hundredth <= 500; hundredth++) {
    const tone = ratingColor(hundredth / 100, true)!;
    const luminances = [ratingLuminance(tone), ratingLuminance(ratingInk(tone))].sort((a, b) => b - a);
    assert.ok((luminances[0] + .05) / (luminances[1] + .05) >= 4.5, tone);
  }
});
