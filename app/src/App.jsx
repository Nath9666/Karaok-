import { useEffect, useMemo, useState } from "react";

// L'appli lit public/base.json (produit par capture/base.js) et laisse explorer
// toutes les chansons des soirées, chantées ou seulement mises en file :
// recherche, tri, filtre par chanteur, et ce qui passe en ce moment.
const TRIS = {
  demandee: { label: "Les plus demandées", fn: (a, b) => b.foisDemandee - a.foisDemandee || b.foisChantee - a.foisChantee },
  chantee: { label: "Les plus chantées", fn: (a, b) => b.foisChantee - a.foisChantee },
  attente: { label: "Demandées mais pas chantées", fn: (a, b) => b.foisPasChantee - a.foisPasChantee },
  recent: { label: "Les plus récentes", fn: (a, b) => (b.derniere || "").localeCompare(a.derniere || "") },
  titre: { label: "Titre (A→Z)", fn: (a, b) => (a.titre || "").localeCompare(b.titre || "") },
  artiste: { label: "Artiste (A→Z)", fn: (a, b) => (a.artiste || "").localeCompare(b.artiste || "") },
};

const FILTRES = {
  toutes: { label: "Toutes les chansons", fn: () => true },
  chantees: { label: "Déjà chantées", fn: (c) => c.foisChantee > 0 },
  jamais: { label: "Jamais chantées (seulement en file)", fn: (c) => c.foisChantee === 0 },
  maintenant: { label: "En lecture ou en file", fn: (c) => c.statut != null },
};

export default function App() {
  const [base, setBase] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [q, setQ] = useState("");
  const [tri, setTri] = useState("demandee");
  const [filtre, setFiltre] = useState("toutes");
  const [chanteur, setChanteur] = useState("");

  useEffect(() => {
    fetch("/base.json", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(setBase)
      .catch(() => setErreur("Impossible de charger base.json. Lance « node base.js » dans capture/."));
  }, []);

  const liste = useMemo(() => {
    if (!base) return [];
    const mots = q.trim().toLowerCase();
    return base.chansons
      .filter(FILTRES[filtre].fn)
      .filter((c) => !chanteur || c.chanteurs?.[chanteur])
      .filter((c) => !mots || `${c.titre} ${c.artiste}`.toLowerCase().includes(mots))
      .sort(TRIS[tri].fn);
  }, [base, q, tri, filtre, chanteur]);

  if (erreur) return <Centre><p className="erreur">{erreur}</p></Centre>;
  if (!base) return <Centre><p className="muet">Chargement…</p></Centre>;

  const r = base.resume;
  return (
    <div className="app">
      <header className="entete">
        <h1>🎤 Catalogue des soirées</h1>
        <p className="muet">
          {r.nbChansons} chansons · {r.nbPassages} passages · {r.nbDemandes} ajouts en file · {r.nbSoirees} soirée
          {r.nbSoirees > 1 ? "s" : ""}
          {base.genereLe ? ` · mis à jour le ${new Date(base.genereLe).toLocaleDateString("fr-FR")}` : ""}
        </p>
      </header>

      <Maintenant m={base.maintenant} />

      <div className="barre">
        <input
          className="recherche"
          placeholder="Rechercher un titre ou un artiste…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={tri} onChange={(e) => setTri(e.target.value)}>
          {Object.entries(TRIS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={filtre} onChange={(e) => setFiltre(e.target.value)}>
          {Object.entries(FILTRES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={chanteur} onChange={(e) => setChanteur(e.target.value)}>
          <option value="">Tous les chanteurs</option>
          {base.chanteurs.map((ch) => (
            <option key={ch.nom} value={ch.nom}>{ch.nom} ({ch.nbPassages})</option>
          ))}
        </select>
      </div>

      <p className="compte muet">{liste.length} résultat{liste.length > 1 ? "s" : ""}</p>

      <ul className="liste">
        {liste.map((c) => <Carte key={c.id} c={c} />)}
      </ul>
      {liste.length === 0 && <p className="muet centre-texte">Aucune chanson ne correspond.</p>}
    </div>
  );
}

// Ce qui passait lors de la dernière capture (en direct si probe.js tourne).
function Maintenant({ m }) {
  if (!m || (!m.enLecture && m.file.length === 0)) return null;
  return (
    <section className="maintenant">
      <div className="muet petit">
        Dernière capture {m.majLe ? new Date(m.majLe).toLocaleString("fr-FR") : ""}
      </div>
      {m.enLecture && (
        <div className="en-lecture">
          ▶ <strong>{m.enLecture.titre}</strong> — {m.enLecture.artiste}
          {m.enLecture.chanteur && <span className="muet"> · {m.enLecture.chanteur}</span>}
        </div>
      )}
      {m.file.length > 0 && (
        <details>
          <summary>{m.file.length} chanson{m.file.length > 1 ? "s" : ""} dans la file</summary>
          <ol className="file">
            {m.file.map((s) => (
              <li key={s.position}>
                {s.titre} — <span className="muet">{s.artiste}{s.chanteur ? ` · ${s.chanteur}` : ""}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function Carte({ c }) {
  const chanteurs = Object.entries(c.chanteurs || {}).sort((a, b) => b[1] - a[1]);
  return (
    <li className="carte">
      <div className="badge" title={`${c.foisDemandee}× demandée`}>{c.foisDemandee}×</div>
      <div className="infos">
        <div className="titre">
          {c.statut === "en_lecture" && <span className="etat lecture">▶ en lecture</span>}
          {c.statut === "en_file" && <span className="etat en-file">en file</span>}
          {c.titre}
        </div>
        <div className="artiste muet">{c.artiste}</div>
        {chanteurs.length > 0 && (
          <div className="chanteurs">
            {chanteurs.map(([nom, n]) => (
              <span key={nom} className="puce">{nom}{n > 1 ? ` ×${n}` : ""}</span>
            ))}
          </div>
        )}
      </div>
      <div className="meta muet">
        <span>{c.foisChantee > 0 ? `${c.foisChantee}× chantée` : "jamais chantée"}</span>
        {c.foisPasChantee > 0 && <span>{c.foisPasChantee}× en file sans passer</span>}
        {c.nbSoirees > 0 && <span>{c.nbSoirees} soirée{c.nbSoirees > 1 ? "s" : ""}</span>}
        {c.derniere && <span>{new Date(c.derniere).toLocaleDateString("fr-FR")}</span>}
      </div>
    </li>
  );
}

function Centre({ children }) {
  return <div className="app centre">{children}</div>;
}
