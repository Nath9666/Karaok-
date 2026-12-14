// Chargement et petites aides autour de public/base.json (produit par capture/base.js).
// Quand le backend Docker (étape 2) existera, seul ce fichier devra changer :
// les écrans ne lisent que ce que `prepareBase` renvoie.

export async function chargeBase() {
  const r = await fetch("/base.json", { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return prepareBase(await r.json());
}

// Ajoute des index pratiques (par id) et normalise les champs « mood »
// qui n'existent pas encore (genre, tempo, énergie viendront de l'étape 2).
export function prepareBase(base) {
  const parId = new Map();
  for (const c of base.chansons) {
    parId.set(c.id, {
      ...c,
      genre: c.genre ?? null,
      tempo: c.tempo ?? null, // BPM
      energie: c.energie ?? null, // 0 → 1
    });
  }
  const chansons = [...parId.values()];
  const soirees = [...(base.soirees || [])].sort((a, b) => b.date.localeCompare(a.date));
  const enrichies = chansons.filter((c) => c.genre || c.tempo != null || c.energie != null).length;
  return { ...base, chansons, parId, soirees, enrichies };
}

export const dateCourte = (iso) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "";

export const dateLongue = (iso) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "";

export const heure = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";

export const pluriel = (n, mot, motPluriel = mot + "s") => `${n} ${n > 1 ? motPluriel : mot}`;

// Nom de la playlist Spotify d'une soirée : « Karaoké du 12/12 ».
export const nomPlaylistSoiree = (soiree) => `Karaoké du ${dateCourte(soiree.date + "T12:00:00")}`;

// Passages (chansons chantées) d'une soirée, dans l'ordre.
export function passagesDe(base, soireeId) {
  return (base.passages || [])
    .filter((p) => p.soiree === soireeId)
    .sort((a, b) => a.demarreeA.localeCompare(b.demarreeA))
    .map((p) => ({ ...p, c: base.parId.get(p.chanson) }))
    .filter((p) => p.c);
}

// Couleur stable par chaîne (pour les pochettes générées).
export function teinte(texte = "") {
  let h = 0;
  for (const ch of texte) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// Navigation par #hash : aller("mood", "depart/123") → #/mood/depart/123
export const aller = (ecran, param) => {
  location.hash = `/${ecran}${param ? `/${param}` : ""}`;
};

// Ignore les pseudos vides ou faits uniquement de ponctuation (« . », « ... »).
export const nomValide = (nom) => Boolean(nom && /[\p{L}\p{N}]/u.test(nom));
