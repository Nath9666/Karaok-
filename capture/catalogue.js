// Usage : node catalogue.js
// Lit tous les fichiers soirees/*.json produits par probe.js et construit un catalogue
// de toutes les chansons vues, pour mieux s'y repérer.
// Écrit catalogue.json ici, et le copie dans ../app/public/ si ce dossier existe
// (c'est le fichier que lit l'appli React).
//
// Pour chaque chanson on regroupe :
//   - foisChantee       : combien de fois elle a vraiment été lancée (toutes soirées confondues)
//   - foisAjouteeEnFile : combien de fois elle a été ajoutée à la file d'attente
//   - soirees           : les dates où elle est passée
//   - chanteurs         : qui l'a chantée et combien de fois
//   - premiere/derniere : première et dernière fois chantée
// Trié par chanson la plus chantée. Aucune dépendance (Node 18+).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "soirees";
const SORTIE = "catalogue.json";
const SORTIE_APP = join("..", "app", "public", "catalogue.json");

const fichiers = readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.endsWith(".tmp"));
if (!fichiers.length) {
  console.error(`Aucun fichier dans ${DIR}/. Lance probe.js d'abord.`);
  process.exit(1);
}

// clé stable d'une chanson : son songId, sinon "titre — artiste" en minuscules
const cle = (s) =>
  s.songId != null ? `id:${s.songId}` : `t:${(s.titre || "").toLowerCase()}|${(s.artiste || "").toLowerCase()}`;

const chansons = new Map(); // clé -> fiche
function fiche(s) {
  const k = cle(s);
  if (!chansons.has(k)) {
    chansons.set(k, {
      songId: s.songId ?? null,
      titre: s.titre ?? null,
      artiste: s.artiste ?? null,
      foisChantee: 0,
      foisAjouteeEnFile: 0,
      soirees: new Set(),
      chanteurs: {},
      premiere: null,
      derniere: null,
    });
  }
  const f = chansons.get(k);
  f.songId ??= s.songId ?? null;
  f.titre ??= s.titre ?? null;
  f.artiste ??= s.artiste ?? null;
  return f;
}

// Reconstitue les ajouts en file d'une soirée, quel que soit le format enregistré :
//   - evenementsFile (nouveau) : on lit directement les "ajouts"
//   - historiqueFile (ancien, photos complètes) : on diffe deux photos consécutives
//   - sinon (très ancien) : on compte la dernière file une fois
function ajoutsEnFile(data) {
  if (data.evenementsFile?.length) {
    return data.evenementsFile.flatMap((e) => e.ajouts ?? []);
  }
  if (data.historiqueFile?.length) {
    const ajouts = [];
    let avant = new Set();
    for (const { file } of data.historiqueFile) {
      for (const s of file) if (!avant.has(cle(s))) ajouts.push(s);
      avant = new Set(file.map(cle));
    }
    return ajouts;
  }
  return data.fileActuelle ?? [];
}

let nbSoirees = 0;
for (const nom of fichiers) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(DIR, nom), "utf8"));
  } catch (e) {
    console.error(`Fichier ignoré (illisible) : ${nom} — ${e.message}`);
    continue;
  }
  nbSoirees++;
  const date = data.date ?? nom.slice(0, 10);

  for (const s of data.chantees ?? []) {
    const f = fiche(s);
    f.foisChantee++;
    f.soirees.add(date);
    if (s.chanteur) f.chanteurs[s.chanteur] = (f.chanteurs[s.chanteur] || 0) + 1;
    const t = s.demarreeA ?? date;
    if (!f.premiere || t < f.premiere) f.premiere = t;
    if (!f.derniere || t > f.derniere) f.derniere = t;
  }

  for (const s of ajoutsEnFile(data)) fiche(s).foisAjouteeEnFile++;
}

const liste = [...chansons.values()]
  .map((f) => ({ ...f, soirees: [...f.soirees].sort(), nbSoirees: f.soirees.size }))
  .sort(
    (a, b) =>
      b.foisChantee - a.foisChantee ||
      b.foisAjouteeEnFile - a.foisAjouteeEnFile ||
      (a.titre || "").localeCompare(b.titre || ""),
  );

const catalogue = {
  genereLe: new Date().toISOString(),
  nbSoireesLues: nbSoirees,
  nbChansons: liste.length,
  chansons: liste,
};
const json = JSON.stringify(catalogue, null, 2);
writeFileSync(SORTIE, json);
if (existsSync(join("..", "app", "public"))) {
  writeFileSync(SORTIE_APP, json);
  console.log(`Copié aussi dans ${SORTIE_APP}`);
}

console.log(`${nbSoirees} soirée(s) lue(s), ${liste.length} chansons différentes → ${SORTIE}`);
console.log("\nTop 10 des plus chantées :");
for (const c of liste.slice(0, 10)) console.log(`  ${c.foisChantee}×  ${c.titre} - ${c.artiste}`);
