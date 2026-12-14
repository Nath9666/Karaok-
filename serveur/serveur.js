// Serveur de l'appli karaoké : une petite API HTTP au-dessus de la base SQLite.
// Lancement (depuis la racine du projet) : npm run serveur   → http://localhost:3001
//
//   GET  /api/sante     → { ok, nbChansons, nbEnrichies }
//   GET  /api/base      → toute la base (même format que base.json + genre/tempo/énergie)
//   POST /api/importer  → relit capture/soirees/ (fait aussi tout seul quand un fichier change)
//   GET  /api/enrichir  → où en est l'enrichissement
//   POST /api/enrichir  → lance l'enrichissement des chansons pas encore faites
//
// Aucune dépendance : uniquement des modules intégrés à Node.
import { createServer } from "node:http";
import { existsSync, watch } from "node:fs";
import { DOSSIER_SOIREES, chansonsAEnrichir, enregistrerEnrichissement, importerSoirees, lireBase, ouvrirDb } from "./db.js";
import { enrichirTout } from "./enrichir.js";

const PORT = Number(process.env.PORT) || 3001;
const db = ouvrirDb();

function importer(raison) {
  try {
    const r = importerSoirees(db);
    console.log(`[import${raison ? ` · ${raison}` : ""}] ${r.nbSoirees} soirée(s), ${r.nbChansons} chansons, ${r.nbPassages} passages`);
    return r;
  } catch (e) {
    console.error(`[import] échec : ${e.message}`);
    return null;
  }
}

importer("démarrage");

// Quand probe.js enregistre une soirée, on réimporte (au plus une fois toutes les 5 s).
if (existsSync(DOSSIER_SOIREES)) {
  let minuterie = null;
  watch(DOSSIER_SOIREES, () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(() => importer("nouvelle capture"), 5000);
  });
}

// Enrichissement en tâche de fond (un seul à la fois).
let enrichissement = { enCours: false, total: 0, faites: 0, ok: 0, introuvables: 0, erreurs: 0, derniere: null };
async function lancerEnrichissement() {
  if (enrichissement.enCours) return;
  const liste = chansonsAEnrichir(db);
  enrichissement = { enCours: true, total: liste.length, faites: 0, ok: 0, introuvables: 0, erreurs: 0, derniere: null };
  console.log(`[enrichir] ${liste.length} chanson(s) à faire`);
  try {
    const fin = await enrichirTout(liste, {
      enregistrer: (id, r) => enregistrerEnrichissement(db, id, r),
      surProgres: (c, r, e) => Object.assign(enrichissement, e, { derniere: `${c.titre} - ${c.artiste}` }),
    });
    console.log(`[enrichir] terminé : ${fin.ok} ok, ${fin.introuvables} introuvables, ${fin.erreurs} erreurs`);
  } catch (e) {
    console.error(`[enrichir] arrêté : ${e.message}`);
  } finally {
    enrichissement.enCours = false;
  }
}

function repondre(res, statut, corps) {
  res.writeHead(statut, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(corps));
}

const serveur = createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const route = `${req.method} ${pathname.replace(/\/$/, "")}`;
  try {
    switch (route) {
      case "GET /api/sante": {
        const { resume } = lireBase(db);
        return repondre(res, 200, { ok: true, nbChansons: resume.nbChansons, nbEnrichies: resume.nbEnrichies });
      }
      case "GET /api/base":
        return repondre(res, 200, lireBase(db));
      case "POST /api/importer": {
        const r = importer("demande");
        return r ? repondre(res, 200, r) : repondre(res, 500, { erreur: "Import impossible, voir la console du serveur" });
      }
      case "GET /api/enrichir":
        return repondre(res, 200, enrichissement);
      case "POST /api/enrichir":
        lancerEnrichissement();
        return repondre(res, 202, enrichissement);
      case "OPTIONS /api/importer":
      case "OPTIONS /api/enrichir":
        res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST" });
        return res.end();
      default:
        return repondre(res, 404, { erreur: `Route inconnue : ${route}` });
    }
  } catch (e) {
    console.error(e);
    return repondre(res, 500, { erreur: e.message });
  }
});

serveur.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Le port ${PORT} est déjà pris : le serveur tourne peut-être déjà dans une autre fenêtre.`);
  else console.error(e);
  process.exit(1);
});

serveur.listen(PORT, () => console.log(`Serveur karaoké prêt : http://localhost:${PORT}/api/base`));
