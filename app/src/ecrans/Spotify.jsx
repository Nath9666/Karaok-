import { useCallback, useEffect, useMemo, useState } from "react";
import { AMBIANCES, classeParMood } from "../mood.js";
import { nomPlaylistSoiree, passagesDe, pluriel } from "../donnees.js";
import { BoutonSpotify, Carte, Pochette } from "../ui/composants.jsx";
import { appelSpotify } from "../spotify.js";

// Export Spotify : une playlist par soirée et une par mood, en un clic.
// Tout passe par le serveur (/api/spotify…) qui garde la connexion au compte.
// Exporter deux fois la même playlist la met à jour au lieu d'en créer une autre.


export default function Spotify({ base }) {
  const [etat, setEtat] = useState(null);
  const [horsLigne, setHorsLigne] = useState(false);
  const [erreur, setErreur] = useState(null);

  const rafraichir = useCallback(
    () =>
      appelSpotify("")
        .then((e) => {
          setEtat(e);
          setHorsLigne(false);
        })
        .catch(() => setHorsLigne(true)),
    [],
  );
  useEffect(() => {
    rafraichir();
  }, [rafraichir]);
  // Pendant un export, on suit la progression chaque seconde.
  useEffect(() => {
    if (!etat?.export) return;
    const t = setTimeout(rafraichir, 1000);
    return () => clearTimeout(t);
  }, [etat, rafraichir]);

  const agir = (fn) => async (...args) => {
    setErreur(null);
    try {
      await fn(...args);
    } catch (e) {
      setErreur(e.message);
    }
  };
  const exporter = agir(async (p) => setEtat(await appelSpotify("/exporter", { cle: p.cle, nom: p.nom, description: p.description, chansons: p.titres.map((c) => c.id) })));

  const parSoiree = useMemo(
    () =>
      base.soirees.map((s) => {
        const vues = new Set();
        const titres = passagesDe(base, s.id).map((p) => p.c).filter((c) => !vues.has(c.id) && vues.add(c.id));
        return { cle: `soiree:${s.id}`, nom: nomPlaylistSoiree(s), description: `Les chansons chantées pendant la soirée karaoké du ${s.date.split("-").reverse().join("/")}.`, titres };
      }),
    [base],
  );
  const parMood = useMemo(
    () =>
      AMBIANCES.map((a) => ({
        cle: `mood:${a.id}`,
        nom: `Karaoké · ${a.label}`,
        description: `Ambiance « ${a.label} » : les 30 chansons de nos soirées karaoké qui collent le mieux.`,
        emoji: a.emoji,
        titres: base.enrichies === 0 ? [] : classeParMood(base.chansons, { energie: a.energie, tempo: a.tempo, genres: a.genres }).slice(0, 30).map((r) => r.c),
      })),
    [base],
  );

  const connecte = etat?.connecte;
  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Export</p>
          <h1>Spotify</h1>
        </div>
      </header>

      <Connexion etat={etat} horsLigne={horsLigne} setEtat={setEtat} agir={agir} />
      {(erreur || etat?.erreur) && <p className="texte-erreur">{erreur || etat.erreur}</p>}
      {etat?.dernierExport && !etat.export && <Resultat r={etat.dernierExport} />}

      <h2 className="section-titre">Une playlist par soirée</h2>
      <div className="grille">
        {parSoiree.map((p) => <CartePlaylist key={p.cle} p={p} etat={etat} connecte={connecte} onExporter={exporter} />)}
      </div>

      <h2 className="section-titre">Une playlist par mood</h2>
      {base.enrichies === 0 && <p className="muet petit">Ces playlists se rempliront quand genre, tempo et énergie seront connus : lance <code>npm run enrichir</code> à la racine du projet.</p>}
      <div className="grille">
        {parMood.map((p) => <CartePlaylist key={p.cle} p={p} etat={etat} connecte={connecte} onExporter={exporter} />)}
      </div>
    </div>
  );
}

function Connexion({ etat, horsLigne, setEtat, agir }) {
  const [clientId, setClientId] = useState("");
  const connecter = agir(async () => {
    const { url } = await appelSpotify("/connexion", { retour: location.href });
    location.href = url;
  });
  const enregistrer = agir(async (e) => {
    e.preventDefault();
    setEtat(await appelSpotify("/reglages", { clientId }));
  });
  const deconnecter = agir(async () => setEtat(await appelSpotify("/deconnexion", {})));

  if (horsLigne)
    return (
      <Carte className="connexion">
        <div className="connexion-ligne">
          <div className="statut"><span className="point" />Serveur arrêté</div>
          <p className="flex-1 muet petit">L'export Spotify passe par le serveur : lance <code>npm run dev</code> à la racine du projet, puis recharge la page.</p>
        </div>
      </Carte>
    );
  if (!etat) return <Carte className="connexion"><p className="muet petit">Chargement…</p></Carte>;

  if (!etat.configure)
    return (
      <Carte className="connexion" titre="Relier l'appli à ton compte Spotify (une seule fois)">
        <ol className="etapes">
          <li>Va sur <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a> et clique sur <b>Create app</b>.</li>
          <li>Nom et description : ce que tu veux (ex. « Karaoké »). Coche <b>Web API</b>.</li>
          <li>Dans <b>Redirect URIs</b>, colle exactement : <code className="copiable">{etat.adresseRetour}</code></li>
          <li>Enregistre, puis copie le <b>Client ID</b> de l'appli ici :</li>
        </ol>
        <form className="connexion-ligne" onSubmit={enregistrer}>
          <div className="champ-code">
            <label htmlFor="client-id">Client ID</label>
            <input id="client-id" value={clientId} onChange={(e) => setClientId(e.target.value.trim())} placeholder="32 caractères" maxLength={32} spellCheck={false} autoComplete="off" />
          </div>
          <button className="btn btn-spotify" disabled={clientId.length !== 32}>Enregistrer</button>
        </form>
        <p className="aide">Pas de mot de passe ni de secret à donner : l'appli ne garde que ce Client ID. Pour que des amis s'en servent aussi, ajoute leur e-mail Spotify dans <b>User Management</b> (5 comptes maximum).</p>
      </Carte>
    );

  if (!etat.connecte)
    return (
      <Carte className="connexion">
        <div className="connexion-ligne">
          <div className="statut"><span className="point" />Non connecté</div>
          <p className="flex-1 muet petit">Connecte ton compte pour créer les playlists en un clic. Elles sont privées : toi seul les vois jusqu'à ce que tu les partages.</p>
          <button className="btn btn-spotify" onClick={connecter}>Se connecter à Spotify</button>
        </div>
        <p className="aide">Spotify te renverra ici après la connexion.</p>
      </Carte>
    );

  return (
    <Carte className="connexion">
      <div className="connexion-ligne">
        <div className="statut statut-direct"><span className="point" />Connecté{etat.utilisateur?.nom ? ` : ${etat.utilisateur.nom}` : ""}</div>
        <p className="flex-1 muet petit">
          {etat.export
            ? `Export de « ${etat.export.nom} » : ${etat.export.faites}/${etat.export.total} chansons cherchées sur Spotify…`
            : `${pluriel(etat.titres?.ok ?? 0, "chanson trouvée", "chansons trouvées")} sur Spotify${etat.titres?.introuvable ? `, ${etat.titres.introuvable} introuvable${etat.titres.introuvable > 1 ? "s" : ""}` : ""}. Les playlists sont privées.`}
        </p>
        <button className="btn" onClick={deconnecter} disabled={Boolean(etat.export)}>Se déconnecter</button>
      </div>
      {etat.export && <div className="progression"><span style={{ width: `${(100 * etat.export.faites) / Math.max(1, etat.export.total)}%` }} /></div>}
    </Carte>
  );
}

function Resultat({ r }) {
  if (!r.ok) return <p className="texte-erreur">Export de « {r.nom} » impossible : {r.erreur}</p>;
  return (
    <Carte className="resultat-export">
      <div className="connexion-ligne">
        <p className="flex-1">
          <b>« {r.nom} »</b> {r.miseAJour ? "mise à jour" : "créée"} avec {pluriel(r.nb, "titre")}.
          {r.introuvables.length > 0 && <span className="muet"> {pluriel(r.introuvables.length, "chanson")} pas trouvée{r.introuvables.length > 1 ? "s" : ""} sur Spotify.</span>}
        </p>
        <a className="btn btn-spotify" href={r.url} target="_blank" rel="noreferrer">Ouvrir dans Spotify</a>
      </div>
      {r.introuvables.length > 0 && (
        <details className="aide">
          <summary>Voir les chansons pas trouvées</summary>
          <ul>{r.introuvables.map((t) => <li key={t}>{t}</li>)}</ul>
        </details>
      )}
    </Carte>
  );
}

function CartePlaylist({ p, etat, connecte, onExporter }) {
  const deja = etat?.playlists?.[p.cle];
  const enCours = etat?.export?.cle === p.cle;
  const occupe = Boolean(etat?.export);
  return (
    <Carte className="playlist">
      <div className="mosaique">
        {p.titres.slice(0, 4).map((c) => <Pochette key={c.id} c={c} taille={56} />)}
        {p.emoji && <span className="mosaique-emoji">{p.emoji}</span>}
      </div>
      <div className="playlist-nom">{p.nom}</div>
      <div className="muet petit">
        {p.titres.length ? pluriel(p.titres.length, "titre") : "Titres choisis une fois le mood connu"}
        {deja && <> · <a href={deja.url} target="_blank" rel="noreferrer">sur Spotify ({deja.nb})</a></>}
      </div>
      <BoutonSpotify
        texte={enCours ? `Export… ${etat.export.faites}/${etat.export.total}` : deja ? "Mettre à jour sur Spotify" : undefined}
        desactive={!connecte || occupe || !p.titres.length}
        titre={!connecte ? "Connecte-toi à Spotify d'abord" : undefined}
        onClick={() => onExporter(p)}
      />
    </Carte>
  );
}
