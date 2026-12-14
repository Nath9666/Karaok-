// Commandes du serveur, à lancer depuis la racine du projet :
//   npm run importer          → (re)lit capture/soirees/ et remplit la base SQLite
//   npm run enrichir          → cherche genre, tempo et énergie des chansons pas encore faites
//   npm run enrichir -- tout  → réessaie aussi les chansons « introuvables »
//   npm run exporter          → écrit app/public/base.json (avec genre/tempo/énergie) pour
//                               utiliser l'appli sans le serveur
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chansonsAEnrichir, compterEnrichies, enregistrerEnrichissement, importerSoirees, lireBase, ouvrirDb } from "./db.js";
import { enrichirTout } from "./enrichir.js";

const ICI = dirname(fileURLToPath(import.meta.url));
const [commande, option] = process.argv.slice(2);
const db = ouvrirDb();

if (commande === "importer") {
  const r = importerSoirees(db);
  console.log(`Import terminé : ${r.nbSoirees} soirée(s), ${r.nbChansons} chansons, ${r.nbPassages} passages, ${r.nbChanteurs} chanteurs.`);
} else if (commande === "enrichir") {
  importerSoirees(db); // pour être sûr d'avoir les dernières soirées
  const liste = chansonsAEnrichir(db, { tout: option === "tout" });
  if (!liste.length) {
    console.log("Toutes les chansons sont déjà enrichies. (« npm run enrichir -- tout » pour réessayer les introuvables)");
  } else {
    console.log(`${liste.length} chanson(s) à enrichir. Compte environ 2 secondes par chanson. Ctrl+C pour arrêter : rien n'est perdu.\n`);
    const etat = await enrichirTout(liste, {
      enregistrer: (id, r) => enregistrerEnrichissement(db, id, r),
      surProgres: (c, r, e) => {
        const infos =
          r.statut === "ok"
            ? [r.genre, r.tempo != null && `${Math.round(r.tempo)} BPM`, r.energie != null && `énergie ${Math.round(r.energie * 100)} %`]
                .filter(Boolean)
                .join(" · ") || "trouvée, sans détails"
            : r.statut === "introuvable"
              ? "introuvable sur Deezer"
              : `erreur : ${r.erreur}`;
        console.log(`[${e.faites}/${e.total}] ${c.titre} - ${c.artiste} → ${infos}`);
      },
    }).catch((e) => console.error(`\nArrêt : ${e.message}.`));
    if (etat) console.log(`\nTerminé : ${etat.ok} enrichies, ${etat.introuvables} introuvables, ${etat.erreurs} en erreur (réessayées au prochain lancement).`);
  }
  console.log("État de la base :", compterEnrichies(db).map((x) => `${x.statut} ${x.n}`).join(", "));
} else if (commande === "exporter") {
  const sortie = join(ICI, "..", "app", "public", "base.json");
  const base = lireBase(db);
  writeFileSync(sortie, JSON.stringify({ ...base, source: "fichier" }, null, 2));
  console.log(`Écrit ${sortie} (${base.resume.nbChansons} chansons dont ${base.resume.nbEnrichies} enrichies).`);
} else {
  console.log("Commandes : importer | enrichir [tout] | exporter");
  process.exitCode = 1;
}
db.close();
