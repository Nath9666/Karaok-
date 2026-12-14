import { useMemo } from "react";
import { AMBIANCES, classeParMood } from "../mood.js";
import { nomPlaylistSoiree, passagesDe, pluriel } from "../donnees.js";
import { Bientot, BoutonSpotify, Carte, Pochette } from "../ui/composants.jsx";

// Export Spotify (étape 4) : une playlist par soirée et une par mood, en un clic.
// Les playlists sont déjà préparées ici ; seul le bouton reste à brancher.
export default function Spotify({ base }) {
  const parSoiree = useMemo(
    () =>
      base.soirees.map((s) => {
        const vues = new Set();
        const titres = passagesDe(base, s.id).map((p) => p.c).filter((c) => !vues.has(c.id) && vues.add(c.id));
        return { id: s.id, nom: nomPlaylistSoiree(s), titres };
      }),
    [base],
  );
  const parMood = useMemo(
    () => AMBIANCES.map((a) => ({ id: a.id, nom: `Karaoké · ${a.label}`, emoji: a.emoji, titres: base.enrichies === 0 ? [] : classeParMood(base.chansons, { energie: a.energie, tempo: a.tempo, genres: a.genres }).slice(0, 30).map((r) => r.c) })),
    [base],
  );

  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Export</p>
          <h1>Spotify</h1>
        </div>
      </header>

      <Carte className="connexion">
        <div className="connexion-ligne">
          <div className="statut"><span className="point" />Non connecté</div>
          <p className="flex-1 muet petit">Connecte ton compte pour créer les playlists en un clic. Elles restent privées par défaut.</p>
          <button className="btn btn-spotify" disabled>Se connecter à Spotify</button>
        </div>
        <p className="aide">La connexion et l'export arrivent à l'étape 4 <Bientot etape={4} />. Les playlists ci-dessous sont déjà prêtes.</p>
      </Carte>

      <h2 className="section-titre">Une playlist par soirée</h2>
      <div className="grille">
        {parSoiree.map((p) => <CartePlaylist key={p.id} p={p} />)}
      </div>

      <h2 className="section-titre">Une playlist par mood</h2>
      {base.enrichies === 0 && <p className="muet petit">Ces playlists se rempliront quand genre, tempo et énergie seront connus : lance <code>npm run enrichir</code> à la racine du projet.</p>}
      <div className="grille">
        {parMood.map((p) => <CartePlaylist key={p.id} p={p} />)}
      </div>
    </div>
  );
}

function CartePlaylist({ p }) {
  return (
    <Carte className="playlist">
      <div className="mosaique">
        {p.titres.slice(0, 4).map((c) => <Pochette key={c.id} c={c} taille={56} />)}
        {p.emoji && <span className="mosaique-emoji">{p.emoji}</span>}
      </div>
      <div className="playlist-nom">{p.nom}</div>
      <div className="muet petit">{p.titres.length ? pluriel(p.titres.length, "titre") : "Titres choisis une fois le mood connu"}</div>
      <BoutonSpotify />
    </Carte>
  );
}
