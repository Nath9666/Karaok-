import { useEffect, useMemo, useState } from "react";

// L'appli lit public/catalogue.json (produit par catalogue.js) et laisse explorer
// toutes les chansons chantées pendant les soirées : recherche, tri, filtre par chanteur.
const TRIS = {
  chantee: { label: "Les plus chantées", fn: (a, b) => b.foisChantee - a.foisChantee },
  file: { label: "Les plus demandées (file)", fn: (a, b) => (b.foisAjouteeEnFile || 0) - (a.foisAjouteeEnFile || 0) },
  recent: { label: "Les plus récentes", fn: (a, b) => (b.derniere || "").localeCompare(a.derniere || "") },
  titre: { label: "Titre (A→Z)", fn: (a, b) => (a.titre || "").localeCompare(b.titre || "") },
  artiste: { label: "Artiste (A→Z)", fn: (a, b) => (a.artiste || "").localeCompare(b.artiste || "") },
};

export default function App() {
  const [cat, setCat] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [q, setQ] = useState("");
  const [tri, setTri] = useState("chantee");
  const [chanteur, setChanteur] = useState("");

  useEffect(() => {
    fetch("/catalogue.json", { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(setCat)
      .catch(() => setErreur("Impossible de charger catalogue.json. Place-le dans le dossier public/ de l'appli."));
  }, []);

  const chanteurs = useMemo(() => {
    if (!cat) return [];
    const set = new Set();
    for (const c of cat.chansons) for (const nom of Object.keys(c.chanteurs || {})) set.add(nom);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [cat]);

  const liste = useMemo(() => {
    if (!cat) return [];
    const mots = q.trim().toLowerCase();
    return cat.chansons
      .filter((c) => !chanteur || (c.chanteurs && c.chanteurs[chanteur]))
      .filter((c) => !mots || `${c.titre} ${c.artiste}`.toLowerCase().includes(mots))
      .sort(TRIS[tri].fn);
  }, [cat, q, tri, chanteur]);

  if (erreur) return <Centre><p className="erreur">{erreur}</p></Centre>;
  if (!cat) return <Centre><p className="muet">Chargement…</p></Centre>;

  return (
    <div className="app">
      <header className="entete">
        <h1>🎤 Catalogue des soirées</h1>
        <p className="muet">
          {cat.nbChansons} chansons · {cat.nbSoireesLues} soirée{cat.nbSoireesLues > 1 ? "s" : ""}
          {cat.genereLe ? ` · généré le ${new Date(cat.genereLe).toLocaleDateString("fr-FR")}` : ""}
        </p>
      </header>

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
        <select value={chanteur} onChange={(e) => setChanteur(e.target.value)}>
          <option value="">Tous les chanteurs</option>
          {chanteurs.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      <p className="compte muet">{liste.length} résultat{liste.length > 1 ? "s" : ""}</p>

      <ul className="liste">
        {liste.map((c) => <Carte key={(c.songId ?? c.titre) + "|" + c.artiste} c={c} />)}
      </ul>
      {liste.length === 0 && <p className="muet centre-texte">Aucune chanson ne correspond.</p>}
    </div>
  );
}

function Carte({ c }) {
  const chanteurs = Object.entries(c.chanteurs || {}).sort((a, b) => b[1] - a[1]);
  return (
    <li className="carte">
      <div className="badge">{c.foisChantee}×</div>
      <div className="infos">
        <div className="titre">{c.titre}</div>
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
        {c.nbSoirees > 0 && <span>{c.nbSoirees} soirée{c.nbSoirees > 1 ? "s" : ""}</span>}
        {c.foisAjouteeEnFile > 0 && <span>{c.foisAjouteeEnFile}× en file</span>}
        {c.derniere && <span>{new Date(c.derniere).toLocaleDateString("fr-FR")}</span>}
      </div>
    </li>
  );
}

function Centre({ children }) {
  return <div className="app centre">{children}</div>;
}
