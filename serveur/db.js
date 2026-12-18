// Base SQLite du serveur (fichier serveur/karaoke.db).
// Utilise le module SQLite intégré à Node (node:sqlite) : rien à installer.
//
// Deux sortes de tables :
//   - celles qui viennent des soirées capturées (soirees, chansons, passages, demandes,
//     chanteurs, infos) : recalculées entièrement à chaque import depuis capture/soirees/,
//     qui reste la source de vérité ;
//   - enrichissements : genre, tempo, énergie… trouvés sur internet pour chaque chanson.
//     Cette table n'est jamais vidée par un import (l'enrichissement prend du temps).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { construireBase } from "../capture/construire-base.js";

const ICI = dirname(fileURLToPath(import.meta.url));
export const DOSSIER_SOIREES = join(ICI, "..", "capture", "soirees");
export const FICHIER_DB = process.env.KARAOKE_DB || join(ICI, "karaoke.db");

let DatabaseSync;
try {
  ({ DatabaseSync } = await import("node:sqlite"));
} catch {
  console.error(
    "Ta version de Node n'a pas SQLite intégré. Installe Node 22.13 ou plus récent (https://nodejs.org), puis relance.",
  );
  process.exit(1);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS soirees (
  id TEXT PRIMARY KEY,           -- "2026-12-11_079802" (nom du fichier de capture)
  date TEXT NOT NULL,
  session TEXT,
  debut TEXT,
  fin TEXT,
  nb_chantees INTEGER,
  nb_chansons_differentes INTEGER,
  nb_ajouts_en_file INTEGER,
  nb_chanteurs INTEGER,
  suivi_file TEXT
);
CREATE TABLE IF NOT EXISTS chansons (
  id TEXT PRIMARY KEY,           -- songId KaraFun (ou "t:titre|artiste")
  rang INTEGER,                  -- ordre : les plus demandées d'abord
  song_id INTEGER,
  titre TEXT,
  artiste TEXT,
  statut TEXT,                   -- en_lecture | en_file | NULL
  fois_chantee INTEGER,
  fois_ajoutee_en_file INTEGER,
  fois_pas_chantee INTEGER,
  fois_demandee INTEGER,
  nb_soirees INTEGER,
  soirees TEXT,                  -- JSON : ["2026-12-11", ...]
  chanteurs TEXT,                -- JSON : { "Mimi": 2, ... }
  premiere TEXT,
  derniere TEXT
);
CREATE TABLE IF NOT EXISTS passages (
  soiree TEXT NOT NULL,
  demarree_a TEXT,
  chanson TEXT NOT NULL,
  chanteur TEXT
);
CREATE INDEX IF NOT EXISTS passages_soiree ON passages(soiree);
CREATE TABLE IF NOT EXISTS demandes (
  soiree TEXT NOT NULL,
  ajoutee_a TEXT,
  chanson TEXT NOT NULL,
  chanteur TEXT,
  devenir TEXT,                  -- chantee | en_file | pas_chantee
  chantee_a TEXT
);
CREATE TABLE IF NOT EXISTS chanteurs (
  nom TEXT PRIMARY KEY,
  nb_passages INTEGER,
  nb_soirees INTEGER,
  chansons TEXT                  -- JSON : [{ chanson, fois }]
);
CREATE TABLE IF NOT EXISTS infos (
  cle TEXT PRIMARY KEY,
  valeur TEXT                    -- JSON
);
CREATE TABLE IF NOT EXISTS enrichissements (
  chanson TEXT PRIMARY KEY,      -- id de la chanson
  statut TEXT NOT NULL,          -- ok | introuvable | erreur
  deezer_id INTEGER,
  isrc TEXT,
  titre_trouve TEXT,
  artiste_trouve TEXT,
  genre TEXT,                    -- genre ramené à la liste de l'appli (Pop, Rock…)
  genres_source TEXT,            -- JSON : genres bruts donnés par Deezer
  annee INTEGER,
  tempo REAL,                    -- BPM
  energie REAL,                  -- 0 → 1
  dansabilite REAL,              -- 0 → 1
  valence REAL,                  -- 0 (triste) → 1 (joyeux)
  sources TEXT,                  -- JSON : d'où vient chaque valeur
  erreur TEXT,
  enrichi_le TEXT
);
-- Spotify (voir spotify.js). Jamais vidées par un import, comme enrichissements.
CREATE TABLE IF NOT EXISTS spotify_reglages (
  cle TEXT PRIMARY KEY,          -- client_id | jetons | utilisateur
  valeur TEXT                    -- JSON
);
CREATE TABLE IF NOT EXISTS spotify_titres (
  chanson TEXT PRIMARY KEY,      -- id de la chanson
  statut TEXT NOT NULL,          -- ok | introuvable | erreur
  uri TEXT,                      -- spotify:track:…
  titre_trouve TEXT,
  artiste_trouve TEXT,
  pochette TEXT,                 -- URL de la pochette de l'album
  erreur TEXT,
  cherche_le TEXT
);
CREATE TABLE IF NOT EXISTS spotify_playlists (
  cle TEXT PRIMARY KEY,          -- soiree:<id> | mood:<id>
  playlist_id TEXT,
  url TEXT,
  nom TEXT,
  nb INTEGER,
  maj_le TEXT
);
`;

export function ouvrirDb(fichier = FICHIER_DB) {
  const db = new DatabaseSync(fichier);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  return db;
}

function transaction(db, fn) {
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// Lit tous les fichiers capture/soirees/*.json.
export function lireFichiersSoirees(dossier = DOSSIER_SOIREES) {
  if (!existsSync(dossier)) return [];
  const soirees = [];
  for (const f of readdirSync(dossier).filter((f) => f.endsWith(".json")).sort()) {
    try {
      soirees.push({ id: f.replace(/\.json$/, ""), data: JSON.parse(readFileSync(join(dossier, f), "utf8")) });
    } catch (e) {
      console.error(`Fichier ignoré (illisible) : ${f} — ${e.message}`);
    }
  }
  return soirees;
}

// Recalcule toutes les tables « soirées » à partir des fichiers de capture.
export function importerSoirees(db, soirees = lireFichiersSoirees()) {
  const base = construireBase(soirees);
  const json = (v) => JSON.stringify(v ?? null);
  transaction(db, () => {
    for (const t of ["soirees", "chansons", "passages", "demandes", "chanteurs", "infos"]) db.exec(`DELETE FROM ${t}`);

    const insSoiree = db.prepare(
      "INSERT INTO soirees VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const s of base.soirees)
      insSoiree.run(s.id, s.date, s.session, s.debut, s.fin, s.nbChantees, s.nbChansonsDifferentes, s.nbAjoutsEnFile, s.nbChanteurs, s.suiviFile);

    const insChanson = db.prepare("INSERT INTO chansons VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    base.chansons.forEach((c, i) =>
      insChanson.run(
        c.id, i, c.songId, c.titre, c.artiste, c.statut, c.foisChantee, c.foisAjouteeEnFile, c.foisPasChantee,
        c.foisDemandee, c.nbSoirees, json(c.soirees), json(c.chanteurs), c.premiere, c.derniere,
      ),
    );

    const insPassage = db.prepare("INSERT INTO passages VALUES (?, ?, ?, ?)");
    for (const p of base.passages) insPassage.run(p.soiree, p.demarreeA, p.chanson, p.chanteur);

    const insDemande = db.prepare("INSERT INTO demandes VALUES (?, ?, ?, ?, ?, ?)");
    for (const d of base.demandes) insDemande.run(d.soiree, d.ajouteeA, d.chanson, d.chanteur, d.devenir, d.chanteeA);

    const insChanteur = db.prepare("INSERT INTO chanteurs VALUES (?, ?, ?, ?)");
    for (const ch of base.chanteurs) insChanteur.run(ch.nom, ch.nbPassages, ch.nbSoirees, json(ch.chansons));

    const insInfo = db.prepare("INSERT INTO infos VALUES (?, ?)");
    insInfo.run("maintenant", json(base.maintenant));
    insInfo.run("genereLe", json(base.genereLe));
  });
  return base.resume;
}

const lireJson = (t) => (t == null ? null : JSON.parse(t));

// Champs d'enrichissement ajoutés à chaque chanson (null tant que pas trouvés).
function champsEnrichis(e, s) {
  return {
    pochette: s?.pochette ?? null,
    spotifyUri: s?.uri ?? null,
    genre: e?.genre ?? null,
    tempo: e?.tempo ?? null,
    energie: e?.energie ?? null,
    annee: e?.annee ?? null,
    dansabilite: e?.dansabilite ?? null,
    valence: e?.valence ?? null,
    isrc: e?.isrc ?? null,
    deezerId: e?.deezer_id ?? null,
    enrichissement: e?.statut ?? null, // ok | introuvable | erreur | null (pas encore tenté)
  };
}

// Renvoie la base au même format que capture/base.json, avec genre/tempo/énergie en plus.
export function lireBase(db) {
  const enrich = new Map(db.prepare("SELECT * FROM enrichissements").all().map((e) => [e.chanson, e]));
  const spotify = new Map(db.prepare("SELECT * FROM spotify_titres WHERE statut = 'ok'").all().map((s) => [s.chanson, s]));
  const chansons = db.prepare("SELECT * FROM chansons ORDER BY rang").all().map((c) => ({
    id: c.id,
    songId: c.song_id,
    titre: c.titre,
    artiste: c.artiste,
    statut: c.statut,
    foisChantee: c.fois_chantee,
    foisAjouteeEnFile: c.fois_ajoutee_en_file,
    foisPasChantee: c.fois_pas_chantee,
    foisDemandee: c.fois_demandee,
    soirees: lireJson(c.soirees),
    chanteurs: lireJson(c.chanteurs),
    premiere: c.premiere,
    derniere: c.derniere,
    nbSoirees: c.nb_soirees,
    ...champsEnrichis(enrich.get(c.id), spotify.get(c.id)),
  }));
  const soirees = db.prepare("SELECT * FROM soirees ORDER BY id").all().map((s) => ({
    id: s.id,
    date: s.date,
    session: s.session,
    debut: s.debut,
    fin: s.fin,
    nbChantees: s.nb_chantees,
    nbChansonsDifferentes: s.nb_chansons_differentes,
    nbAjoutsEnFile: s.nb_ajouts_en_file,
    nbChanteurs: s.nb_chanteurs,
    suiviFile: s.suivi_file,
  }));
  const passages = db.prepare("SELECT * FROM passages ORDER BY rowid").all().map((p) => ({
    soiree: p.soiree,
    demarreeA: p.demarree_a,
    chanson: p.chanson,
    chanteur: p.chanteur,
  }));
  const demandes = db.prepare("SELECT * FROM demandes ORDER BY rowid").all().map((d) => ({
    soiree: d.soiree,
    ajouteeA: d.ajoutee_a,
    chanson: d.chanson,
    chanteur: d.chanteur,
    devenir: d.devenir,
    chanteeA: d.chantee_a,
  }));
  const chanteurs = db.prepare("SELECT * FROM chanteurs ORDER BY rowid").all().map((ch) => ({
    nom: ch.nom,
    nbPassages: ch.nb_passages,
    nbSoirees: ch.nb_soirees,
    chansons: lireJson(ch.chansons),
  }));
  const infos = Object.fromEntries(db.prepare("SELECT * FROM infos").all().map((i) => [i.cle, lireJson(i.valeur)]));
  return {
    version: 1,
    genereLe: infos.genereLe ?? null,
    source: "serveur",
    resume: {
      nbSoirees: soirees.length,
      nbChansons: chansons.length,
      nbPassages: passages.length,
      nbDemandes: demandes.length,
      nbChanteurs: chanteurs.length,
      nbEnrichies: chansons.filter((c) => c.enrichissement === "ok").length,
    },
    maintenant: infos.maintenant ?? { soiree: null, majLe: null, enLecture: null, file: [] },
    chansons,
    chanteurs,
    soirees,
    passages,
    demandes,
  };
}

// Chansons à enrichir, en vérifiant d'abord la base : celles qui ont déjà un résultat
// ne sont pas redemandées. Ordre : en lecture, puis dans la file, puis les plus demandées.
//   - par défaut : jamais tentées + celles en erreur (on réessaie) ;
//   - nouvelles : seulement les jamais tentées (enrichissement automatique du serveur) ;
//   - tout : aussi les « introuvables ».
export function chansonsAEnrichir(db, { tout = false, nouvelles = false } = {}) {
  const filtre = tout ? "" : nouvelles ? "WHERE e.chanson IS NULL" : "WHERE e.chanson IS NULL OR e.statut = 'erreur'";
  return db
    .prepare(
      `SELECT c.id, c.titre, c.artiste FROM chansons c LEFT JOIN enrichissements e ON e.chanson = c.id ${filtre}
       ORDER BY CASE c.statut WHEN 'en_lecture' THEN 0 WHEN 'en_file' THEN 1 ELSE 2 END, c.rang`,
    )
    .all();
}

export function enregistrerEnrichissement(db, chanson, r) {
  db.prepare(
    `INSERT OR REPLACE INTO enrichissements
     (chanson, statut, deezer_id, isrc, titre_trouve, artiste_trouve, genre, genres_source, annee, tempo, energie,
      dansabilite, valence, sources, erreur, enrichi_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    chanson,
    r.statut,
    r.deezerId ?? null,
    r.isrc ?? null,
    r.titreTrouve ?? null,
    r.artisteTrouve ?? null,
    r.genre ?? null,
    JSON.stringify(r.genresSource ?? []),
    r.annee ?? null,
    r.tempo ?? null,
    r.energie ?? null,
    r.dansabilite ?? null,
    r.valence ?? null,
    JSON.stringify(r.sources ?? {}),
    r.erreur ?? null,
    new Date().toISOString(),
  );
}

export function compterEnrichies(db) {
  return db.prepare("SELECT statut, COUNT(*) AS n FROM enrichissements GROUP BY statut").all();
}
