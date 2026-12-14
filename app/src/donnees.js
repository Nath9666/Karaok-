// Chargement des données de l'appli.
// 1. Le serveur (npm run serveur) : /api/base, avec genre, tempo et énergie de chaque chanson.
// 2. Sinon, le fichier public/base.json (produit par capture/base.js ou « npm run exporter »).
// Les écrans ne lisent que ce que `prepareBase` renvoie.

async function lireJson(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.json();
}

export async function chargeBase() {
  try {
    return prepareBase(await lireJson("/api/base"), "serveur");
  } catch {
    return prepareBase(await lireJson("/base.json"), "fichier");
  }
}

// Décennie d'une année : 1984 → « Années 80 », 2003 → « Années 2000 ».
export function decennie(annee) {
  if (!annee) return null;
  const d = Math.floor(annee / 10) * 10;
  return d >= 2000 ? `Années ${d}` : `Années ${String(d).slice(2)}`;
}

// Étiquettes servant au classement par mood : le genre, la décennie, et « Ballade »
// pour les chansons calmes.
function etiquettes(c) {
  const t = [];
  if (c.genre) t.push(c.genre);
  const dec = decennie(c.annee);
  if (dec) t.push(dec);
  if (c.energie != null && c.energie < 0.4 && (c.tempo == null || c.tempo < 100)) t.push("Ballade");
  return t;
}

// Ajoute des index pratiques (par id) et normalise les champs « mood »
// (genre, tempo, énergie, année : null tant que la chanson n'est pas enrichie).
export function prepareBase(base, source = base.source ?? "fichier") {
  const parId = new Map();
  for (const c of base.chansons) {
    const ch = {
      ...c,
      genre: c.genre ?? null,
      tempo: c.tempo ?? null, // BPM
      energie: c.energie ?? null, // 0 → 1
      annee: c.annee ?? null,
    };
    ch.etiquettes = etiquettes(ch);
    parId.set(c.id, ch);
  }
  const chansons = [...parId.values()];
  const soirees = [...(base.soirees || [])].sort((a, b) => b.date.localeCompare(a.date));
  const enrichies = chansons.filter((c) => c.genre || c.tempo != null || c.energie != null).length;
  return { ...base, source, chansons, parId, soirees, enrichies };
}

// Profil de mood d'une liste de chansons : énergie et tempo moyens, genres dominants.
export function profilMood(chansons) {
  const moyenne = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
  const genres = {};
  for (const c of chansons) if (c.genre) genres[c.genre] = (genres[c.genre] || 0) + 1;
  const connues = chansons.filter((c) => c.genre || c.energie != null || c.tempo != null).length;
  return {
    connues,
    energie: moyenne(chansons.map((c) => c.energie).filter((v) => v != null)),
    tempo: moyenne(chansons.map((c) => c.tempo).filter((v) => v != null)),
    genres: Object.entries(genres).sort((a, b) => b[1] - a[1]).slice(0, 3),
  };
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
