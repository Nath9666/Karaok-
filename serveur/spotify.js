// Liaison avec Spotify : connexion au compte, recherche des chansons, création des playlists.
//
// Connexion : « Authorization Code + PKCE ». Il suffit du Client ID de ton appli Spotify
// (pas de secret à garder). Les jetons restent dans la base SQLite du serveur (karaoke.db),
// l'appli dans le navigateur ne les voit jamais.
//
// Règles Spotify à connaître (décembre 2026) :
//   - l'adresse de retour doit utiliser 127.0.0.1 (localhost est refusé) :
//     http://127.0.0.1:3001/api/spotify/retour ;
//   - une appli en mode « Personal » (ex-Development) ne marche que pour son propriétaire
//     (qui doit avoir Premium) et les comptes ajoutés dans « User Management » ;
//   - la recherche renvoie au plus 10 résultats ; les playlists se créent avec POST /me/playlists
//     et se remplissent avec /playlists/{id}/items (les anciennes routes /tracks sont fermées).
//
// Chaque chanson KaraFun est cherchée une seule fois puis gardée en base (table spotify_titres) :
// d'abord par ISRC (trouvé par l'enrichissement Deezer), sinon par titre + artiste.
import { createHash, randomBytes } from "node:crypto";
import { normaliser, ressemblance } from "./enrichir.js";

const COMPTES = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
export const PORTEE = "playlist-modify-private playlist-modify-public";
const SEUIL = 0.7; // ressemblance minimale titre + artiste pour accepter un résultat
const ORIGINES_OK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export const adresseRetour = (port) => `http://127.0.0.1:${port}/api/spotify/retour`;
const base64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Note de ressemblance entre une chanson KaraFun et un titre Spotify (même calcul que pour Deezer).
export function ressemblanceSpotify(chanson, titre) {
  const artistes = titre.artists?.length ? titre.artists : [{ name: "" }];
  return Math.max(...artistes.map((a) => ressemblance(chanson, { title: titre.name, artist: { name: a.name } })));
}

// Choisit le meilleur titre d'une liste de résultats (null si rien ne ressemble assez).
export function choisirTitre(chanson, titres, seuil = SEUIL) {
  let meilleur = null;
  for (const t of titres ?? []) {
    if (!t?.uri) continue;
    const note = ressemblanceSpotify(chanson, t);
    if (!meilleur || note > meilleur.note) meilleur = { note, t };
  }
  return meilleur && meilleur.note >= seuil ? meilleur.t : null;
}

export function creerSpotify(db, { fetch: f = globalThis.fetch, port = 3001, clientIdEnv = process.env.SPOTIFY_CLIENT_ID } = {}) {
  const enAttente = new Map(); // state → { verifier, retour, cree }
  let exportEnCours = null; // { cle, nom, total, faites, ... }
  let dernierExport = null;
  let derniereErreur = null;

  // ---------- Réglages (Client ID, jetons, utilisateur) ----------
  const lire = (cle) => {
    const l = db.prepare("SELECT valeur FROM spotify_reglages WHERE cle = ?").get(cle);
    return l ? JSON.parse(l.valeur) : null;
  };
  const ecrire = (cle, valeur) =>
    valeur == null
      ? db.prepare("DELETE FROM spotify_reglages WHERE cle = ?").run(cle)
      : db.prepare("INSERT OR REPLACE INTO spotify_reglages VALUES (?, ?)").run(cle, JSON.stringify(valeur));
  const clientId = () => clientIdEnv || lire("client_id");

  function etat() {
    const playlists = Object.fromEntries(
      db.prepare("SELECT * FROM spotify_playlists").all().map((p) => [p.cle, { id: p.playlist_id, url: p.url, nom: p.nom, nb: p.nb, majLe: p.maj_le }]),
    );
    const titres = Object.fromEntries(db.prepare("SELECT statut, COUNT(*) AS n FROM spotify_titres GROUP BY statut").all().map((x) => [x.statut, x.n]));
    return {
      configure: Boolean(clientId()),
      clientIdVientDe: clientIdEnv ? "variable SPOTIFY_CLIENT_ID" : clientId() ? "appli" : null,
      connecte: Boolean(lire("jetons")),
      utilisateur: lire("utilisateur"),
      adresseRetour: adresseRetour(port),
      erreur: derniereErreur,
      export: exportEnCours,
      dernierExport,
      playlists,
      titres,
    };
  }

  function configurer(id) {
    const propre = String(id ?? "").trim();
    if (!/^[0-9a-f]{32}$/i.test(propre)) throw new Error("Client ID invalide : 32 caractères (chiffres et lettres a à f), à copier depuis le tableau de bord Spotify.");
    ecrire("client_id", propre);
    derniereErreur = null;
    return etat();
  }

  // ---------- Connexion (PKCE) ----------
  function urlConnexion(retour) {
    const id = clientId();
    if (!id) throw new Error("Ajoute d'abord le Client ID de ton appli Spotify.");
    let origine = "http://localhost:5173";
    try {
      const o = new URL(retour).origin;
      if (ORIGINES_OK.test(o)) origine = o;
    } catch {}
    const verifier = base64url(randomBytes(48));
    const state = base64url(randomBytes(16));
    for (const [s, v] of enAttente) if (Date.now() - v.cree > 15 * 60_000) enAttente.delete(s);
    enAttente.set(state, { verifier, retour: `${origine}/#/spotify`, cree: Date.now() });
    const params = new URLSearchParams({
      client_id: id,
      response_type: "code",
      redirect_uri: adresseRetour(port),
      scope: PORTEE,
      state,
      code_challenge_method: "S256",
      code_challenge: base64url(createHash("sha256").update(verifier).digest()),
    });
    return `${COMPTES}/authorize?${params}`;
  }

  async function demanderJetons(corps) {
    const r = await f(`${COMPTES}/api/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId(), ...corps }).toString(),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Spotify a refusé la connexion (${j.error_description || j.error || r.status})`);
    const anciens = lire("jetons");
    const jetons = {
      acces: j.access_token,
      rafraichir: j.refresh_token || anciens?.rafraichir, // Spotify ne renvoie pas toujours un nouveau jeton de rafraîchissement
      expire: Date.now() + (j.expires_in ?? 3600) * 1000,
    };
    ecrire("jetons", jetons);
    return jetons;
  }

  // Appelé par Spotify (GET /api/spotify/retour?code=…&state=…). Renvoie l'adresse où renvoyer le navigateur.
  async function recevoirRetour(params) {
    const attente = enAttente.get(params.get("state"));
    if (!attente) {
      derniereErreur = "La connexion a expiré ou vient d'un autre onglet : recommence.";
      return "http://localhost:5173/#/spotify";
    }
    enAttente.delete(params.get("state"));
    try {
      if (params.get("error")) throw new Error(params.get("error") === "access_denied" ? "Connexion annulée sur Spotify." : `Spotify : ${params.get("error")}`);
      await demanderJetons({
        grant_type: "authorization_code",
        code: params.get("code"),
        redirect_uri: adresseRetour(port),
        code_verifier: attente.verifier,
      });
      const moi = await api("/me");
      ecrire("utilisateur", { id: moi.id, nom: moi.display_name || moi.id, url: moi.external_urls?.spotify ?? null });
      derniereErreur = null;
    } catch (e) {
      derniereErreur = e.message;
      ecrire("jetons", null);
    }
    return attente.retour;
  }

  function deconnecter() {
    ecrire("jetons", null);
    ecrire("utilisateur", null);
    derniereErreur = null;
    return etat();
  }

  // ---------- Appels à l'API ----------
  async function jetonValide() {
    const j = lire("jetons");
    if (!j) throw new Error("Pas connecté à Spotify.");
    if (Date.now() < j.expire - 60_000) return j.acces;
    if (!j.rafraichir) throw new Error("Connexion Spotify expirée : reconnecte-toi.");
    return (await demanderJetons({ grant_type: "refresh_token", refresh_token: j.rafraichir })).acces;
  }

  async function api(chemin, { method = "GET", corps } = {}) {
    for (let essai = 0; essai < 4; essai++) {
      const r = await f(`${API}${chemin}`, {
        method,
        headers: { Authorization: `Bearer ${await jetonValide()}`, ...(corps ? { "Content-Type": "application/json" } : {}) },
        body: corps ? JSON.stringify(corps) : undefined,
      });
      if (r.status === 429) {
        const secondes = Number(r.headers?.get?.("Retry-After")) || 2;
        if (secondes > 60) throw new Error(`Spotify demande d'attendre ${Math.round(secondes / 60)} min (trop de requêtes).`);
        await attendre(secondes * 1000);
        continue;
      }
      if (r.status === 401 && essai === 0) {
        const j = lire("jetons");
        if (j) ecrire("jetons", { ...j, expire: 0 }); // force le rafraîchissement
        continue;
      }
      if (r.status === 204) return {};
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const e = new Error(r.status === 403 ? "Spotify refuse l'accès (403). Vérifie que ton compte est bien ajouté dans « User Management » de l'appli Spotify." : `Spotify ${r.status} : ${j.error?.message || "erreur"}`);
        e.status = r.status;
        throw e;
      }
      return j;
    }
    throw new Error("Spotify ne répond pas (trop de requêtes), réessaie dans un moment.");
  }

  // ---------- Recherche d'une chanson ----------
  async function chercherTitre(chanson) {
    const recherche = async (q) =>
      (await api(`/search?type=track&limit=10&market=from_token&q=${encodeURIComponent(q)}`)).tracks?.items ?? [];
    if (chanson.isrc) {
      // L'ISRC désigne l'enregistrement exact ; on vérifie quand même que ça ressemble (ISRC parfois faux).
      const t = choisirTitre(chanson, await recherche(`isrc:${chanson.isrc}`), 0.4);
      if (t) return t;
    }
    const titre = normaliser(chanson.titre);
    const artiste = normaliser(String(chanson.artiste ?? "").split(/,|&| et | feat/i)[0]);
    for (const q of [`track:${titre} artist:${artiste}`, `${titre} ${artiste}`]) {
      if (!q.trim()) continue;
      const t = choisirTitre(chanson, await recherche(q));
      if (t) return t;
    }
    return null;
  }

  // Titre Spotify d'une chanson, en regardant d'abord la base.
  async function titreDe(chanson) {
    const deja = db.prepare("SELECT * FROM spotify_titres WHERE chanson = ?").get(chanson.id);
    if (deja && deja.statut !== "erreur") return deja;
    let ligne;
    try {
      const t = await chercherTitre(chanson);
      ligne = t
        ? { statut: "ok", uri: t.uri, titre_trouve: t.name, artiste_trouve: t.artists?.map((a) => a.name).join(", "), pochette: t.album?.images?.at(-2)?.url ?? t.album?.images?.[0]?.url ?? null }
        : { statut: "introuvable" };
    } catch (e) {
      // Réseau coupé, connexion expirée, accès refusé : problème général, on arrête tout.
      if (!e.status) throw new Error(/connect|attendre|Spotify/i.test(e.message) ? e.message : `Spotify injoignable (${e.message}). Vérifie ta connexion internet.`);
      if (e.status === 401 || e.status === 403 || e.status === 429) throw e;
      ligne = { statut: "erreur", erreur: e.message };
    }
    ligne = { uri: null, titre_trouve: null, artiste_trouve: null, pochette: null, erreur: null, ...ligne, chanson: chanson.id };
    db.prepare(
      "INSERT OR REPLACE INTO spotify_titres (chanson, statut, uri, titre_trouve, artiste_trouve, pochette, erreur, cherche_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(ligne.chanson, ligne.statut, ligne.uri, ligne.titre_trouve, ligne.artiste_trouve, ligne.pochette, ligne.erreur, new Date().toISOString());
    return ligne;
  }

  // ---------- Export d'une playlist ----------
  // cle : identifiant stable de la playlist dans l'appli (« soiree:2026-12-11_079802 », « mood:chauffe »).
  // Un deuxième export de la même clé met à jour la playlist au lieu d'en créer une autre.
  function lancerExport({ cle, nom, description, chansons }) {
    if (exportEnCours) throw new Error(`Un export est déjà en cours (« ${exportEnCours.nom} »).`);
    if (!lire("jetons")) throw new Error("Connecte-toi d'abord à Spotify.");
    if (!cle || !nom || !Array.isArray(chansons) || !chansons.length) throw new Error("Playlist vide.");
    const parId = db.prepare(
      "SELECT c.id, c.titre, c.artiste, e.isrc FROM chansons c LEFT JOIN enrichissements e ON e.chanson = c.id WHERE c.id = ?",
    );
    const liste = [...new Set(chansons.map(String))].map((id) => parId.get(id)).filter(Boolean);
    exportEnCours = { cle, nom, total: liste.length, faites: 0, trouvees: 0, debut: new Date().toISOString() };
    const promesse = exporter({ cle, nom, description, liste })
      .then((r) => (dernierExport = { cle, nom, ok: true, ...r }))
      .catch((e) => (dernierExport = { cle, nom, ok: false, erreur: e.message }))
      .finally(() => {
        exportEnCours = null;
        console.log(`[spotify] ${dernierExport.ok ? `« ${nom} » : ${dernierExport.nb} titres, ${dernierExport.introuvables.length} introuvables` : `échec : ${dernierExport.erreur}`}`);
      });
    return { etat: etat(), promesse };
  }

  async function exporter({ cle, nom, description, liste }) {
    const uris = [];
    const introuvables = [];
    for (const c of liste) {
      const t = await titreDe(c);
      if (t.statut === "ok") {
        if (!uris.includes(t.uri)) uris.push(t.uri);
        exportEnCours.trouvees++;
      } else introuvables.push(`${c.titre} - ${c.artiste}`);
      exportEnCours.faites++;
    }
    if (!uris.length) throw new Error("Aucune chanson trouvée sur Spotify.");

    const corpsPlaylist = { name: nom, description: description ?? "Créée par l'appli Karaoké", public: false };
    const connue = db.prepare("SELECT * FROM spotify_playlists WHERE cle = ?").get(cle);
    let id = connue?.playlist_id;
    let url = connue?.url;
    if (id) {
      try {
        await api(`/playlists/${id}`, { method: "PUT", corps: { name: nom, description: corpsPlaylist.description } });
        await api(`/playlists/${id}/items`, { method: "PUT", corps: { uris: uris.slice(0, 100) } }); // remplace le contenu
      } catch (e) {
        if (e.status !== 404 && e.status !== 403) throw e;
        id = null; // playlist supprimée côté Spotify : on en refait une
      }
    }
    if (!id) {
      const p = await api("/me/playlists", { method: "POST", corps: corpsPlaylist });
      id = p.id;
      url = p.external_urls?.spotify ?? `https://open.spotify.com/playlist/${id}`;
      await api(`/playlists/${id}/items`, { method: "POST", corps: { uris: uris.slice(0, 100) } });
    }
    for (let i = 100; i < uris.length; i += 100) await api(`/playlists/${id}/items`, { method: "POST", corps: { uris: uris.slice(i, i + 100) } });

    db.prepare("INSERT OR REPLACE INTO spotify_playlists VALUES (?, ?, ?, ?, ?, ?)").run(cle, id, url, nom, uris.length, new Date().toISOString());
    return { url, nb: uris.length, introuvables, miseAJour: Boolean(connue && connue.playlist_id === id) };
  }

  return { etat, configurer, urlConnexion, recevoirRetour, deconnecter, lancerExport, titreDe, api };
}
