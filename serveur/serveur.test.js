// Tests : npm test (depuis la racine). Aucun appel réseau : Deezer et ReccoBeats sont simulés.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chansonsAEnrichir, enregistrerEnrichissement, importerSoirees, lireBase, lireFichiersSoirees, ouvrirDb } from "./db.js";
import { choisirGenre, enrichirChanson, normaliser, ressemblance } from "./enrichir.js";

test("normaliser enlève accents, ponctuation et mentions entre parenthèses", () => {
  assert.equal(normaliser("J'irai où tu iras (Live)"), "j irai ou tu iras");
  assert.equal(normaliser("Désenchantée feat. Kate Ryan"), "desenchantee");
});

test("ressemblance : bon titre + un des artistes d'un duo", () => {
  const c = { titre: "J'irai où tu iras", artiste: "Céline Dion & Jean-Jacques Goldman" };
  assert.ok(ressemblance(c, { title: "J'irai où tu iras", artist: { name: "Céline Dion" } }) >= 0.9);
  assert.ok(ressemblance(c, { title: "Pour que tu m'aimes encore", artist: { name: "Céline Dion" } }) < 0.7);
});

test("choisirGenre préfère le genre le plus précis", () => {
  assert.equal(choisirGenre(["Pop", "Chanson française"]), "Variété française");
  assert.equal(choisirGenre(["Rap/Hip Hop"]), "Rap / Hip-hop");
  assert.equal(choisirGenre(["Pop"]), "Pop");
  assert.equal(choisirGenre([]), null);
});

// Faux fetch qui imite les réponses de Deezer et ReccoBeats.
function fauxFetch({ bpm = 0, reccoStatut = 200 } = {}) {
  const appels = [];
  const json = (corps, status = 200) => ({ ok: status < 400, status, json: async () => corps, headers: new Headers() });
  const f = async (url, opts = {}) => {
    appels.push(url);
    if (url.includes("/search"))
      return json({ data: [{ id: 42, title: "Les Corons", artist: { name: "Pierre Bachelet" }, album: { id: 7 }, preview: "https://cdn/x.mp3" }] });
    if (url.includes("/track/42"))
      return json({ id: 42, isrc: "FRZ018200123", bpm, release_date: "1982-05-01", album: { id: 7 }, preview: "https://cdn/x.mp3" });
    if (url.includes("/album/7")) return json({ genres: { data: [{ name: "Chanson française" }] } });
    if (url.endsWith("x.mp3")) return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) };
    if (url.includes("reccobeats")) {
      assert.equal(opts.method, "POST");
      return json({ energy: 0.62, danceability: 0.5, valence: 0.4, tempo: 92.4 }, reccoStatut);
    }
    throw new Error(`URL inattendue ${url}`);
  };
  return { f, appels };
}

test("enrichirChanson combine Deezer et ReccoBeats", async () => {
  const { f } = fauxFetch();
  const r = await enrichirChanson({ titre: "Les Corons", artiste: "Pierre Bachelet" }, { fetch: f });
  assert.equal(r.statut, "ok");
  assert.equal(r.genre, "Variété française");
  assert.equal(r.annee, 1982);
  assert.equal(r.isrc, "FRZ018200123");
  assert.equal(r.energie, 0.62);
  assert.equal(r.tempo, 92.4); // Deezer n'a pas de BPM (0) → tempo de ReccoBeats
  assert.equal(r.sources.tempo, "reccobeats");
});

test("enrichirChanson préfère le BPM Deezer et survit à une panne de ReccoBeats", async () => {
  const { f } = fauxFetch({ bpm: 120, reccoStatut: 500 });
  const r = await enrichirChanson({ titre: "Les Corons", artiste: "Pierre Bachelet" }, { fetch: f });
  assert.equal(r.statut, "ok");
  assert.equal(r.tempo, 120);
  assert.equal(r.energie, undefined);
  assert.match(r.erreur, /ReccoBeats 500/);
});

test("enrichirChanson : introuvable quand rien ne ressemble", async () => {
  const f = async () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: 1, title: "Autre chose", artist: { name: "Quelqu'un" } }] }) });
  const r = await enrichirChanson({ titre: "Les Corons", artiste: "Pierre Bachelet" }, { fetch: f });
  assert.equal(r.statut, "introuvable");
});

test("import des vraies soirées dans SQLite, puis relecture au format base.json", () => {
  const db = ouvrirDb(":memory:");
  const soirees = lireFichiersSoirees();
  const resume = importerSoirees(db, soirees);
  assert.ok(resume.nbSoirees >= 1);
  const base = lireBase(db);
  assert.equal(base.chansons.length, resume.nbChansons);
  assert.equal(base.passages.length, resume.nbPassages);
  assert.equal(base.resume.nbEnrichies, 0);

  const premiere = base.chansons[0];
  enregistrerEnrichissement(db, premiere.id, { statut: "ok", genre: "Pop", tempo: 110, energie: 0.7 });
  // Un nouvel import ne doit pas effacer l'enrichissement.
  importerSoirees(db, soirees);
  const apres = lireBase(db).chansons.find((c) => c.id === premiere.id);
  assert.equal(apres.genre, "Pop");
  assert.equal(apres.energie, 0.7);
  assert.equal(chansonsAEnrichir(db).length, resume.nbChansons - 1);
  db.close();
});

test("chansonsAEnrichir vérifie la base : déjà faites jamais redemandées, erreurs seulement en manuel", () => {
  const db = ouvrirDb(":memory:");
  importerSoirees(db, lireFichiersSoirees());
  const [a, b] = chansonsAEnrichir(db);
  enregistrerEnrichissement(db, a.id, { statut: "ok", genre: "Pop" });
  enregistrerEnrichissement(db, b.id, { statut: "erreur", erreur: "réseau" });
  const nouvelles = chansonsAEnrichir(db, { nouvelles: true }).map((c) => c.id);
  assert.ok(!nouvelles.includes(a.id) && !nouvelles.includes(b.id));
  const manuel = chansonsAEnrichir(db).map((c) => c.id);
  assert.ok(!manuel.includes(a.id) && manuel.includes(b.id));
  db.close();
});

test("demarrerCapture refuse un code invalide", async () => {
  const { demarrerCapture } = await import("./capture.js");
  assert.throws(() => demarrerCapture("abc"), /Code de session invalide/);
});

test("une soirée qui passe minuit reste une seule soirée, datée du jour où elle commence", async () => {
  const { construireBase, dateSoiree } = await import("../capture/construire-base.js");
  // Heure de Paris en hiver = UTC+1
  assert.equal(dateSoiree("2026-12-14T21:30:00Z"), "2026-12-14"); // 22h30
  assert.equal(dateSoiree("2026-12-15T03:59:00Z"), "2026-12-14"); // 4h59 le lendemain
  assert.equal(dateSoiree("2026-12-15T12:00:00Z"), "2026-12-15"); // 13h : nouvelle journée
  const chanson = (songId, demarreeA) => ({ songId, titre: `T${songId}`, artiste: "A", demarreeA });
  // Capture lancée à 22h30, puis relancée à 1h (ancien probe.js : nouveau fichier daté du 15).
  const base = construireBase([
    { id: "2026-12-14_079802", data: { session: "079802", date: "2026-12-14", majLe: "2026-12-14T23:50:00Z", chantees: [chanson(1, "2026-12-14T21:40:00Z"), chanson(2, "2026-12-14T23:10:00Z")] } },
    { id: "2026-12-15_079802", data: { session: "079802", date: "2026-12-15", majLe: "2026-12-15T04:00:00Z", chantees: [chanson(3, "2026-12-15T00:20:00Z"), chanson(4, "2026-12-15T03:50:00Z")] } },
  ]);
  assert.equal(base.soirees.length, 1);
  assert.equal(base.soirees[0].id, "2026-12-14_079802");
  assert.equal(base.soirees[0].nbChantees, 4);
  assert.equal(base.soirees[0].fin, "2026-12-15T04:00:00Z");
  assert.deepEqual(base.chansons.find((c) => c.id === "4").soirees, ["2026-12-14"]);
});
