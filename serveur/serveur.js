// Serveur de l'appli karaoké : une petite API HTTP au-dessus de la base SQLite.
// Lancement (depuis la racine du projet) : npm run serveur   → http://localhost:3001
//
//   GET  /api/sante            → { ok, nbChansons, nbEnrichies }
//   GET  /api/base             → toute la base (même format que base.json + genre/tempo/énergie)
//   POST /api/importer         → relit capture/soirees/ (fait aussi tout seul quand un fichier change)
//   GET  /api/enrichir         → où en est l'enrichissement
//   POST /api/enrichir         → enrichit aussi les chansons en erreur (les nouvelles le sont toutes seules)
//   GET  /api/capture          → la capture KaraFun tourne-t-elle ? (code, journal)
//   POST /api/capture          → { "code": "079802" } : lance la capture de la soirée (probe.js)
//   POST /api/capture/arreter  → arrête la capture
//   GET  /api/spotify          → connecté ? playlists déjà exportées, export en cours
//   POST /api/spotify/reglages → { "clientId": "…" } : Client ID de ton appli Spotify
//   POST /api/spotify/connexion → { url } : page Spotify où se connecter
//   GET  /api/spotify/retour   → Spotify y renvoie après la connexion (adresse à déclarer chez Spotify)
//   POST /api/spotify/deconnexion
//   POST /api/spotify/exporter → { cle, nom, description, chansons: [id…] } : crée ou met à jour la playlist
//
// Ce qui se passe tout seul :
//   1. probe.js (lancé par l'appli ou à la main) écrit la soirée dans capture/soirees/ ;
//   2. le serveur voit le fichier changer et réimporte la base (le calcul de base.js) ;
//   3. les chansons jamais vues sont enrichies tout de suite (genre, tempo, énergie),
//      en commençant par celle en lecture et celles de la file. Une chanson déjà en base
//      n'est jamais redemandée.
//
// Aucune dépendance : uniquement des modules intégrés à Node.
import { createServer } from "node:http";
import { existsSync, mkdirSync, watch } from "node:fs";
import { DOSSIER_SOIREES, chansonsAEnrichir, enregistrerEnrichissement, importerSoirees, lireBase, ouvrirDb } from "./db.js";
import { enrichirTout } from "./enrichir.js";
import { arreterCapture, demarrerCapture, etatCapture } from "./capture.js";
import { creerSpotify } from "./spotify.js";

const PORT = Number(process.env.PORT) || 3001;
const AUTO = process.env.KARAOKE_ENRICHIR_AUTO !== "0"; // KARAOKE_ENRICHIR_AUTO=0 pour désactiver
const db = ouvrirDb();
const spotify = creerSpotify(db, { port: PORT });

// ---------- Enrichissement (un seul à la fois) ----------
let enrichissement = { enCours: false, total: 0, faites: 0, ok: 0, introuvables: 0, erreurs: 0, derniere: null, arret: null };
let aRelancer = false;

async function lancerEnrichissement({ nouvelles = true } = {}) {
  if (enrichissement.enCours) {
    aRelancer = true; // de nouvelles chansons sont arrivées pendant qu'on travaillait
    return;
  }
  const liste = chansonsAEnrichir(db, { nouvelles });
  if (!liste.length) return;
  enrichissement = { enCours: true, total: liste.length, faites: 0, ok: 0, introuvables: 0, erreurs: 0, derniere: null, arret: null };
  console.log(`[enrichir] ${liste.length} chanson(s) à faire`);
  try {
    const fin = await enrichirTout(liste, {
      enregistrer: (id, r) => enregistrerEnrichissement(db, id, r),
      surProgres: (c, r, e) => {
        Object.assign(enrichissement, e, { derniere: `${c.titre} - ${c.artiste}` });
        const infos = r.statut === "ok" ? [r.genre, r.tempo && `${Math.round(r.tempo)} BPM`, r.energie != null && `énergie ${Math.round(r.energie * 100)} %`].filter(Boolean).join(" · ") : r.statut;
        console.log(`[enrichir] ${c.titre} - ${c.artiste} → ${infos}`);
      },
    });
    console.log(`[enrichir] terminé : ${fin.ok} ok, ${fin.introuvables} introuvables, ${fin.erreurs} erreurs`);
  } catch (e) {
    enrichissement.arret = e.message;
    console.error(`[enrichir] arrêté : ${e.message}`);
    aRelancer = false; // services injoignables : on attendra la prochaine capture
  } finally {
    enrichissement.enCours = false;
  }
  if (aRelancer) {
    aRelancer = false;
    lancerEnrichissement({ nouvelles: true });
  }
}

// ---------- Import des soirées ----------
function importer(raison) {
  try {
    const r = importerSoirees(db);
    console.log(`[import${raison ? ` · ${raison}` : ""}] ${r.nbSoirees} soirée(s), ${r.nbChansons} chansons, ${r.nbPassages} passages`);
    if (AUTO) lancerEnrichissement({ nouvelles: true });
    return r;
  } catch (e) {
    console.error(`[import] échec : ${e.message}`);
    return null;
  }
}

importer("démarrage");

// Quand probe.js enregistre la soirée, on réimporte 3 s après (une fois, même s'il écrit
// plusieurs fois entre-temps).
mkdirSync(DOSSIER_SOIREES, { recursive: true });
if (existsSync(DOSSIER_SOIREES)) {
  let prevu = null;
  watch(DOSSIER_SOIREES, (_type, fichier) => {
    if (prevu || (fichier && !String(fichier).endsWith(".json"))) return;
    prevu = setTimeout(() => {
      prevu = null;
      importer("nouvelle capture");
    }, 3000);
  });
}

// ---------- HTTP ----------
function repondre(res, statut, corps) {
  res.writeHead(statut, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(corps));
}

async function lireCorps(req) {
  let texte = "";
  for await (const morceau of req) texte += morceau;
  try {
    return texte ? JSON.parse(texte) : {};
  } catch {
    return {};
  }
}

const serveur = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const route = `${req.method} ${pathname.replace(/\/$/, "")}`;
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type" });
      return res.end();
    }
    // Les routes Spotify agissent sur ton compte : seulement depuis l'appli (pas depuis un autre site).
    const origine = req.headers.origin;
    if (pathname.startsWith("/api/spotify") && req.method === "POST" && origine && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origine))
      return repondre(res, 403, { erreur: "Origine refusée" });
    switch (route) {
      case "GET /api/sante": {
        const { resume } = lireBase(db);
        return repondre(res, 200, { ok: true, nbChansons: resume.nbChansons, nbEnrichies: resume.nbEnrichies });
      }
      case "GET /api/base":
        return repondre(res, 200, { ...lireBase(db), capture: etatCapture(), enrichissement });
      case "POST /api/importer": {
        const r = importer("demande");
        return r ? repondre(res, 200, r) : repondre(res, 500, { erreur: "Import impossible, voir la console du serveur" });
      }
      case "GET /api/enrichir":
        return repondre(res, 200, enrichissement);
      case "POST /api/enrichir":
        lancerEnrichissement({ nouvelles: false });
        return repondre(res, 202, enrichissement);
      case "GET /api/capture":
        return repondre(res, 200, etatCapture());
      case "POST /api/capture": {
        const { code } = await lireCorps(req);
        return repondre(res, 200, demarrerCapture(String(code ?? "").trim()));
      }
      case "POST /api/capture/arreter":
        return repondre(res, 200, arreterCapture());
      case "GET /api/spotify":
        return repondre(res, 200, spotify.etat());
      case "POST /api/spotify/reglages":
        return repondre(res, 200, spotify.configurer((await lireCorps(req)).clientId));
      case "POST /api/spotify/connexion":
        return repondre(res, 200, { url: spotify.urlConnexion((await lireCorps(req)).retour) });
      case "GET /api/spotify/retour": {
        const retour = await spotify.recevoirRetour(new URL(req.url, "http://localhost").searchParams);
        res.writeHead(302, { Location: retour });
        return res.end();
      }
      case "POST /api/spotify/deconnexion":
        return repondre(res, 200, spotify.deconnecter());
      case "POST /api/spotify/exporter":
        return repondre(res, 202, spotify.lancerExport(await lireCorps(req)).etat);
      default:
        return repondre(res, 404, { erreur: `Route inconnue : ${route}` });
    }
  } catch (e) {
    console.error(e.message);
    return repondre(res, 400, { erreur: e.message });
  }
});

serveur.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Le port ${PORT} est déjà pris : le serveur tourne peut-être déjà dans une autre fenêtre.`);
  else console.error(e);
  process.exit(1);
});

// Ctrl+C : on arrête aussi la capture si elle tourne.
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    arreterCapture();
    process.exit(0);
  });

serveur.listen(PORT, () => {
  console.log(`Serveur karaoké prêt : http://localhost:${PORT}/api/base`);
  // npm run serveur -- 079802 : lance aussi la capture de la soirée
  const code = process.argv[2];
  if (code) demarrerCapture(code);
});
