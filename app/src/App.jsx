import { useCallback, useEffect, useState } from "react";
import { chargeBase, dateCourte } from "./donnees.js";
import CeSoir from "./ecrans/CeSoir.jsx";
import Mood from "./ecrans/Mood.jsx";
import Soirees from "./ecrans/Soirees.jsx";
import Catalogue from "./ecrans/Catalogue.jsx";
import Spotify from "./ecrans/Spotify.jsx";

// Navigation par #hash (pas besoin de routeur) : #/mood, #/soirees/2026-12-11_079802…
const ECRANS = [
  { id: "ce-soir", label: "Ce soir", icone: "🎤", Comp: CeSoir },
  { id: "mood", label: "Suggestions", icone: "✨", Comp: Mood },
  { id: "soirees", label: "Soirées", icone: "📅", Comp: Soirees },
  { id: "catalogue", label: "Catalogue", icone: "📚", Comp: Catalogue },
  { id: "spotify", label: "Spotify", icone: "🎧", Comp: Spotify },
];

function lireHash() {
  const [ecran = "ce-soir", ...reste] = location.hash.replace(/^#\/?/, "").split("/");
  return { ecran: ECRANS.some((e) => e.id === ecran) ? ecran : "ce-soir", param: reste.join("/") || null };
}


export default function App() {
  const [base, setBase] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [route, setRoute] = useState(lireHash);
  // Relit les données (utilisé par « Ce soir » pendant une capture en direct).
  const recharger = useCallback(() => chargeBase().then(setBase), []);

  useEffect(() => {
    recharger().catch(() => setErreur("Impossible de charger les données. Lance « npm run dev » à la racine du projet (voir README)."));
    const maj = () => {
      setRoute(lireHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", maj);
    return () => window.removeEventListener("hashchange", maj);
  }, []);

  const { Comp } = ECRANS.find((e) => e.id === route.ecran);

  return (
    <div className="coque">
      <nav className="nav" aria-label="Navigation principale">
        <a className="logo" href="#/ce-soir">
          <span className="logo-icone">🎤</span>
          <span className="logo-texte">Karaoké<span className="logo-point">.</span></span>
        </a>
        <ul className="nav-liens">
          {ECRANS.map((e) => (
            <li key={e.id}>
              <a href={`#/${e.id}`} className={route.ecran === e.id ? "actif" : ""} aria-current={route.ecran === e.id ? "page" : undefined}>
                <span className="nav-icone">{e.icone}</span>
                <span className="nav-label">{e.label}</span>
              </a>
            </li>
          ))}
        </ul>
        {base && (
          <div className="nav-pied">
            <div>{base.resume.nbChansons} chansons · {base.resume.nbSoirees} soirées</div>
            {base.genereLe && <div>Données du {dateCourte(base.genereLe)}</div>}
            <div title={base.source === "serveur" ? "Données lues depuis le serveur" : "Données lues depuis base.json (serveur arrêté)"}>
              {base.source === "serveur" ? "● Serveur" : "○ Fichier"} · {base.enrichies} enrichies
            </div>
          </div>
        )}
      </nav>

      <main className="contenu">
        {erreur && <p className="erreur">{erreur}</p>}
        {!erreur && !base && <Squelette />}
        {base && <Comp base={base} param={route.param} recharger={recharger} />}
      </main>
    </div>
  );
}

function Squelette() {
  return (
    <div className="squelette" aria-label="Chargement">
      <div className="sq sq-titre" />
      <div className="sq sq-bloc" />
      <div className="sq sq-bloc" />
    </div>
  );
}
