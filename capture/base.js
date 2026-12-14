// Usage : node base.js
// Construit la base de données des soirées (base.json) à partir de tous les fichiers
// soirees/*.json produits par probe.js, et la copie dans ../app/public/ (l'appli la lit).
//
// Les fichiers de soirée restent la source de vérité : base.json est entièrement
// recalculée à chaque lancement, on peut donc la régénérer sans rien perdre.
//
// Contenu de base.json :
//   - maintenant : ce qui est en lecture et la file d'attente lors de la dernière capture
//   - chansons   : une fiche par chanson (chantée OU seulement mise en file), avec ses compteurs
//   - chanteurs  : qui chante quoi
//   - soirees    : le résumé de chaque soirée
//   - passages   : l'historique de chaque chanson lancée (qui, quand, quelle soirée)
//   - demandes   : l'historique de chaque ajout dans la file, et ce qu'il est devenu
//                  (chantee, en_file, ou pas_chantee = retirée ou jamais lancée)
// Aucune dépendance (Node 18+).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { construireBase } from "./construire-base.js";

const DIR = "soirees";
const SORTIE = "base.json";
const SORTIE_APP = join("..", "app", "public", "base.json");

const fichiers = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();
if (!fichiers.length) {
  console.error(`Aucun fichier dans ${DIR}/. Lance probe.js d'abord.`);
  process.exit(1);
}

// ---------- Lecture des soirées ----------
const soirees = [];
for (const f of fichiers) {
  try {
    const data = JSON.parse(readFileSync(join(DIR, f), "utf8"));
    soirees.push({ fichier: f, data, id: f.replace(/\.json$/, "") });
  } catch (e) {
    console.error(`Fichier ignoré (illisible) : ${f} — ${e.message}`);
  }
}


const base = construireBase(soirees);
const { maintenant } = base;
const liste = base.chansons;

const json = JSON.stringify(base, null, 2);
writeFileSync(SORTIE, json);
if (existsSync(join("..", "app", "public"))) {
  writeFileSync(SORTIE_APP, json);
  console.log(`Copié aussi dans ${SORTIE_APP}`);
}

const r = base.resume;
console.log(
  `${r.nbSoirees} soirée(s), ${r.nbChansons} chansons, ${r.nbPassages} passages, ${r.nbDemandes} ajouts en file, ${r.nbChanteurs} chanteurs → ${SORTIE}`,
);
console.log("\nTop 10 des plus demandées (chantées + mises en file) :");
for (const c of liste.slice(0, 10))
  console.log(`  ${c.foisDemandee}× demandée, ${c.foisChantee}× chantée  ${c.titre} - ${c.artiste}`);
if (maintenant.enLecture) console.log(`\nEn lecture : ${maintenant.enLecture.titre} - ${maintenant.enLecture.artiste}`);
if (maintenant.file.length) console.log(`File d'attente : ${maintenant.file.length} chanson(s)`);
