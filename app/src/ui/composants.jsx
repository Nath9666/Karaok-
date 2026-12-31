import { teinte } from "../donnees.js";

// Pochette de l'album sur Spotify quand la chanson y a été trouvée, sinon une pochette générée.
export function Pochette({ c, taille = 44 }) {
  if (c.pochette)
    return <img className="pochette" src={c.pochette} width={taille} height={taille} alt="" loading="lazy" style={{ width: taille, height: taille, objectFit: "cover" }} />;
  const h = teinte(c.artiste || c.titre);
  const initiales = (c.artiste || c.titre || "?").replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
  return (
    <div
      className="pochette"
      style={{ width: taille, height: taille, background: `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${(h + 50) % 360} 70% 38%))` }}
      aria-hidden="true"
    >
      {initiales}
    </div>
  );
}

// Étiquettes de mood d'une chanson (vides tant qu'elle n'est pas enrichie).
export function TagsMood({ c }) {
  const tags = [];
  if (c.genre) tags.push(<span key="g" className="tag">{c.genre}</span>);
  if (c.annee) tags.push(<span key="a" className="tag">{c.annee}</span>);
  if (c.tempo != null) tags.push(<span key="t" className="tag">{Math.round(c.tempo)} BPM</span>);
  if (c.energie != null)
    tags.push(
      <span key="e" className="tag tag-energie" title={`Énergie ${Math.round(c.energie * 100)} %`}>
        <span className="jauge"><span style={{ width: `${c.energie * 100}%` }} /></span>
      </span>,
    );
  if (!tags.length) return null;
  return <div className="tags">{tags}</div>;
}

export function LigneChanson({ c, rang, sous, droite, onClick, actif }) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp className={`ligne ${onClick ? "cliquable" : ""} ${actif ? "actif" : ""}`} onClick={onClick}>
      {rang != null && <span className="rang">{rang}</span>}
      <Pochette c={c} />
      <span className="ligne-infos">
        <span className="ligne-titre">
          {c.statut === "en_lecture" && <span className="etat lecture">▶ en lecture</span>}
          {c.statut === "en_file" && <span className="etat en-file">en file</span>}
          {c.titre}
        </span>
        <span className="ligne-sous">{sous ?? c.artiste}</span>
        <TagsMood c={c} />
      </span>
      {droite && <span className="ligne-droite">{droite}</span>}
    </Comp>
  );
}

export function Vide({ icone, titre, children, action }) {
  return (
    <div className="vide">
      <div className="vide-icone">{icone}</div>
      <div>
        <div className="vide-titre">{titre}</div>
        {children && <p className="vide-texte">{children}</p>}
        {action}
      </div>
    </div>
  );
}

export function Bientot({ etape, children = "Bientôt" }) {
  return (
    <span className="bientot" title={etape ? `Arrive à l'étape ${etape} de la feuille de route` : undefined}>
      {children}
      {etape ? ` · étape ${etape}` : ""}
    </span>
  );
}

export function Stat({ valeur, label }) {
  return (
    <div className="stat">
      <div className="stat-valeur">{valeur}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function Carte({ titre, action, children, className = "" }) {
  return (
    <section className={`carte ${className}`}>
      {(titre || action) && (
        <header className="carte-entete">
          {titre && <h2>{titre}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function BoutonSpotify({ nom, texte, desactive = true, titre, onClick }) {
  return (
    <button className="btn btn-spotify" disabled={desactive} title={titre} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.6 14.4a.62.62 0 0 1-.86.2c-2.35-1.43-5.3-1.76-8.79-.96a.62.62 0 1 1-.28-1.21c3.81-.87 7.08-.5 9.72 1.11.3.18.39.57.21.86Zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.24 1.33.36.22.48.7.25 1.07Zm.1-2.83C14.7 8.94 9.38 8.76 6.3 9.7a.94.94 0 1 1-.54-1.8c3.53-1.07 9.4-.86 13.1 1.34a.94.94 0 0 1-.95 1.61Z" />
      </svg>
      {texte ?? (nom ? `Exporter « ${nom} »` : "Exporter vers Spotify")}
    </button>
  );
}
