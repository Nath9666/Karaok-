// Appels au serveur pour l'export Spotify (le serveur garde la connexion au compte).
export async function appelSpotify(chemin = "", corps) {
  const r = await fetch(
    `/api/spotify${chemin}`,
    corps ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) } : { cache: "no-store" },
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erreur || `Erreur ${r.status}`);
  return j;
}

// Nombre de titres envoyés pour une playlist de suggestions.
export const TITRES_PAR_PLAYLIST = 30;
