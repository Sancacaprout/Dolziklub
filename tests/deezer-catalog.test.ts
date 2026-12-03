import assert from "node:assert/strict";
import test from "node:test";
import {
  deezerAlbumTerms, deezerName, searchDeezerCatalog, searchDeezerTracks, searchDeezerWithFallback,
} from "../src/lib/deezer-catalog";

test("album parsing preserves hyphenated titles and respects the explicit artist", () => {
  assert.deepEqual(deezerAlbumTerms("RE-ANIMATOR", "Everything Everything"), { title: "RE-ANIMATOR", artist: "Everything Everything" });
  assert.deepEqual(deezerAlbumTerms("RE-ANIMATOR", ""), { title: "RE-ANIMATOR", artist: "" });
  assert.deepEqual(deezerAlbumTerms("Everything Everything - RE-ANIMATOR", ""), { title: "RE-ANIMATOR", artist: "Everything Everything" });
});

test("album fallback encodes the original text and validates the simple results", async () => {
  const calls: string[] = [];
  const found = await searchDeezerWithFallback<{ title: string }, string>(
    "album", "L’École du micro d’argent", "IAM", 10,
    items => items.filter(item => deezerName(item.title) === deezerName("L'Ecole du micro d'argent")).map(item => item.title),
    async input => {
      const query = new URL(String(input)).searchParams.get("q") ?? "";
      calls.push(query);
      return Response.json({ data: query.startsWith("artist:") ? [] : [{ title: "L'École du micro d'argent" }, { title: "Autre album" }] });
    },
  );
  assert.deepEqual(calls, ['artist:"IAM" album:"L’École du micro d’argent"', "L’École du micro d’argent IAM"]);
  assert.deepEqual(found, ["L'École du micro d'argent"]);
});

test("Deezer's HTTP 200 error is not an empty result and does not trigger a retry", async () => {
  let calls = 0;
  await assert.rejects(searchDeezerTracks("Titre", "Artiste", "", async () => {
    calls++;
    return Response.json({ error: { code: 4, message: "Quota limit exceeded" } });
  }), /deezer_(invalid_catalog_response|api_error_4)/);
  assert.equal(calls, 1);
  assert.deepEqual(await searchDeezerCatalog("artist", "Sans résultat", 8, async () => Response.json({ data: [] })), []);
});

test("the player rejects other artists, albums and editions even after fallback", async () => {
  const items = [
    { id: 11, title: "One More Time", artist: { name: "Daft Punk" }, album: { title: "Compilation" } },
    { id: 12, title: "One More Time (Radio Edit)", artist: { name: "Daft Punk" }, album: { title: "Discovery" } },
    { id: 13, title: "One More Time", artist: { name: "Autre artiste" }, album: { title: "Discovery" } },
    { id: 14, title: "One More Time", artist: { name: "Daft Punk" }, album: { title: "Discovery" } },
  ];
  let calls = 0;
  const found = await searchDeezerTracks("One More Time", "Daft Punk", "Discovery", async () =>
    Response.json({ data: ++calls === 1 ? items.slice(0, 3) : items }),
  );
  assert.deepEqual(found.map(item => item.id), [14]);
  assert.equal(calls, 2);
  assert.equal(deezerName("L’Été (featuring Ami)"), deezerName("L'ete (feat. Ami)"));
});
