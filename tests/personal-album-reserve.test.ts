import assert from "node:assert/strict";
import test from "node:test";
import { moveReserveEntry, parseAlbumLink, reserveMatch, type KnownAlbum, type ReserveAlbum } from "../src/lib/personal-album-reserve";

const album: ReserveAlbum = { title: "L’Écho", artist: "Test Quartet", release_year: 2001, cover: null, deezer_id: "42", spotify_id: null };

test("only recognizes HTTPS album URLs with a supported exact hostname", () => {
  assert.deepEqual(parseAlbumLink("https://www.deezer.com/fr/album/42?utm=ignored"), { platform: "deezer", id: "42" });
  assert.deepEqual(parseAlbumLink("https://open.spotify.com/intl-fr/album/abcdefghijklmnopqrstuv?si=1"), {
    platform: "spotify", id: "abcdefghijklmnopqrstuv",
  });
  for (const link of ["https://deezer.com.evil.example/album/42", "https://evil@deezer.com/album/42",
    "https://www.deezer.com/track/42", "http://www.deezer.com/album/42", "https://open.spotify.com/track/abcdefghijklmnopqrstuv"]) {
    assert.equal(parseAlbumLink(link), null);
  }
});

test("differentiates reliable matches, ambiguous text and distinct editions", () => {
  const match: KnownAlbum = { ...album, id: "archive-1", proposed: true };
  assert.deepEqual(reserveMatch(album, [match]), { status: "proposed", canonical: "archive-1" });
  assert.equal(reserveMatch(album, [{ ...match, proposed: false }]).status, "present");
  assert.equal(reserveMatch(album, [{ ...match, deezer_id: "43" }]).status, "new");
  assert.equal(reserveMatch(album, [{ ...match, artist: "Other Artist" , deezer_id: null }]).status, "new");
  assert.equal(reserveMatch(album, [{ ...match, release_year: null, deezer_id: null }]).status, "unknown");
  assert.equal(reserveMatch(album, [{ ...match, deezer_id: null }, { ...match, id: "archive-2", deezer_id: null }]).status, "unknown");
});

test("reordering keeps the input intact and ignores unknown rows", () => {
  const entries = ["first", "second", "third"].map(id => ({ id }));
  assert.deepEqual(moveReserveEntry(entries, "first", "third").map(item => item.id), ["second", "third", "first"]);
  assert.deepEqual(entries.map(item => item.id), ["first", "second", "third"]);
  assert.equal(moveReserveEntry(entries, "second", "missing"), entries);
});
