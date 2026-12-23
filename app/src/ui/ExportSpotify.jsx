import { useEffect, useState } from "react";
import { appelSpotify } from "../spotify.js";
import { BoutonSpotify } from "./composants.jsx";

// Bouton « Exporter vers Spotify » autonome, pour les écrans Suggestions et Soirées.
// cle : identifiant stable de la playlist (réexporter la même clé met la playlist à jour).
export function ExportSpotify({ cle, nom, description, chansons }) {
  const [etat, setEtat] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [lance, setLance] = useState(false);

  useEffect(() => {
    let annule = false;
    appelSpotify()
      .then((e) => !annule && setEtat(e))
      .catch(() => !annule && setEtat({ horsLigne: true }));
    return () => {
      annule = true;
    };
  }, []);
  // Suit l'export qu'on a lancé jusqu'au bout.
  useEffect(() => {
    if (!etat?.export) return;
    const t = setTimeout(() => appelSpotify().then(setEtat).catch(() => {}), 1000);
    return () => clearTimeout(t);
  }, [etat]);

  if (!etat) return <BoutonSpotify nom={nom} desactive />;
  if (etat.horsLigne) return <BoutonSpotify nom={nom} desactive titre="Lance le serveur (npm run dev) pour exporter vers Spotify" />;
  if (!etat.connecte)
    return (
      <a className="btn btn-spotify" href="#/spotify" title="Relie d'abord ton compte Spotify">
        Connecter Spotify pour exporter
      </a>
    );

  const enCours = etat.export?.cle === cle;
  const fini = lance && !etat.export && etat.dernierExport?.cle === cle ? etat.dernierExport : null;
  const deja = etat.playlists?.[cle];
  const exporter = async () => {
    setErreur(null);
    setLance(true);
    try {
      setEtat(await appelSpotify("/exporter", { cle, nom, description, chansons: chansons.map((c) => c.id) }));
    } catch (e) {
      setErreur(e.message);
    }
  };

  return (
    <div className="export-spotify">
      <BoutonSpotify
        nom={nom}
        texte={enCours ? `Export… ${etat.export.faites}/${etat.export.total}` : deja ? "Mettre à jour sur Spotify" : undefined}
        desactive={Boolean(etat.export) || !chansons.length}
        onClick={exporter}
      />
      {(deja || fini?.ok) && (
        <a className="petit" href={(fini ?? deja).url} target="_blank" rel="noreferrer">
          Ouvrir dans Spotify{fini?.ok ? ` (${fini.nb} titres${fini.introuvables.length ? `, ${fini.introuvables.length} pas trouvés` : ""})` : ""}
        </a>
      )}
      {(erreur || (fini && !fini.ok)) && <span className="petit texte-erreur">{erreur || fini.erreur}</span>}
    </div>
  );
}
