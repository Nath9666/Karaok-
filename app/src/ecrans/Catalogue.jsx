import { useMemo, useState } from "react";
import { dateCourte, pluriel } from "../donnees.js";
import { LigneChanson, Vide } from "../ui/composants.jsx";
import { aller } from "../donnees.js";

// Toutes les chansons des soirées (chantées ou seulement mises en file).
const TRIS = {
  demandee: { label: "Les plus demandées", fn: (a, b) => b.foisDemandee - a.foisDemandee || b.foisChantee - a.foisChantee },
  chantee: { label: "Les plus chantées", fn: (a, b) => b.foisChantee - a.foisChantee },
  attente: { label: "Demandées mais pas chantées", fn: (a, b) => b.foisPasChantee - a.foisPasChantee },
  recent: { label: "Les plus récentes", fn: (a, b) => (b.derniere || "").localeCompare(a.derniere || "") },
  titre: { label: "Titre (A→Z)", fn: (a, b) => (a.titre || "").localeCompare(b.titre || "") },
  artiste: { label: "Artiste (A→Z)", fn: (a, b) => (a.artiste || "").localeCompare(b.artiste || "") },
};

const FILTRES = {
  toutes: { label: "Toutes", fn: () => true },
  chantees: { label: "Déjà chantées", fn: (c) => c.foisChantee > 0 },
  jamais: { label: "Jamais chantées", fn: (c) => c.foisChantee === 0 },
  maintenant: { label: "En lecture / en file", fn: (c) => c.statut != null },
};

export default function Catalogue({ base }) {
  const [q, setQ] = useState("");
  const [tri, setTri] = useState("demandee");
  const [filtre, setFiltre] = useState("toutes");
  const [chanteur, setChanteur] = useState("");

  const liste = useMemo(() => {
    const mots = q.trim().toLowerCase();
    return base.chansons
      .filter(FILTRES[filtre].fn)
      .filter((c) => !chanteur || c.chanteurs?.[chanteur])
      .filter((c) => !mots || `${c.titre} ${c.artiste}`.toLowerCase().includes(mots))
      .sort(TRIS[tri].fn);
  }, [base, q, tri, filtre, chanteur]);

  const r = base.resume;
  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Tout ce qui est passé en soirée</p>
          <h1>Catalogue</h1>
        </div>
        <p className="muet petit">
          {r.nbChansons} chansons · {r.nbPassages} passages · {r.nbDemandes} ajouts en file · {r.nbChanteurs} chanteurs
        </p>
      </header>

      <div className="barre collante">
        <input className="recherche" type="search" placeholder="Rechercher un titre ou un artiste…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={tri} onChange={(e) => setTri(e.target.value)} aria-label="Trier">
          {Object.entries(TRIS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={chanteur} onChange={(e) => setChanteur(e.target.value)} aria-label="Chanteur">
          <option value="">Tous les chanteurs</option>
          {base.chanteurs.map((ch) => <option key={ch.nom} value={ch.nom}>{ch.nom} ({ch.nbPassages})</option>)}
        </select>
      </div>
      <div className="choix filtres">
        {Object.entries(FILTRES).map(([k, v]) => (
          <button key={k} className={`puce-choix ${filtre === k ? "actif" : ""}`} onClick={() => setFiltre(k)}>{v.label}</button>
        ))}
        <span className="muet petit compte">{pluriel(liste.length, "résultat")}</span>
      </div>

      <div className="liste">
        {liste.map((c) => (
          <LigneChanson
            key={c.id}
            c={c}
            onClick={() => aller("mood", `depart/${c.id}`)}
            sous={
              <>
                {c.artiste}
                {Object.keys(c.chanteurs || {}).length > 0 && <span className="muet"> · {Object.keys(c.chanteurs).slice(0, 3).join(", ")}{Object.keys(c.chanteurs).length > 3 ? "…" : ""}</span>}
              </>
            }
            droite={
              <span className="compteurs">
                <span className="badge" title={`${c.foisDemandee}× demandée`}>{c.foisDemandee}×</span>
                <span className="muet petit">{c.foisChantee > 0 ? `${c.foisChantee}× chantée` : "jamais chantée"}</span>
                {c.derniere && <span className="muet petit">{dateCourte(c.derniere)}</span>}
              </span>
            }
          />
        ))}
      </div>
      {liste.length === 0 && <Vide icone="🔍" titre="Aucune chanson ne correspond">Essaie un autre mot ou retire un filtre.</Vide>}
    </div>
  );
}
