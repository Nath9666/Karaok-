// Enrichissement des chansons : genre, année, tempo (BPM) et énergie.
//
// L'API Spotify « audio-features » est fermée aux nouvelles applis depuis novembre 2024.
// On passe donc par deux services gratuits, sans compte ni clé :
//   1. Deezer (api.deezer.com) : on cherche la chanson par titre + artiste, et on récupère
//      son ISRC (code unique, utile pour Spotify plus tard), son BPM, son année, le genre
//      de l'album et un extrait audio de 30 secondes.
//   2. ReccoBeats (api.reccobeats.com) : on lui envoie cet extrait de 30 s, il calcule
//      l'énergie, la « dansabilité », la valence (joyeux/triste) et le tempo.
// Si un service ne répond pas, on garde ce qu'on a trouvé avec l'autre.

const DEEZER = "https://api.deezer.com";
const RECCOBEATS = "https://api.reccobeats.com/v1";
const PAUSE_MS = 400; // politesse entre deux appels (Deezer : 50 appels / 5 s maximum)

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Rapprochement titre / artiste ----------

// Minuscules, sans accents, sans ponctuation, sans « (version live) », « feat. X »…
export function normaliser(texte = "") {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(feat|ft|featuring)\b.*$/, " ")
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Les artistes KaraFun peuvent être « A & B » ou « A feat. B » : on garde chaque nom.
const nomsArtistes = (artiste = "") =>
  artiste
    .split(/\s*(?:&|,|\bfeat\.?|\bft\.?|\bet\b|\bvs\.?|\bx\b|\/)\s*/i)
    .map(normaliser)
    .filter(Boolean);

// Note de 0 à 1 : à quel point un résultat Deezer correspond à la chanson KaraFun.
export function ressemblance(chanson, resultat) {
  const t1 = normaliser(chanson.titre);
  const t2 = normaliser(resultat.title_short || resultat.title);
  const a2 = normaliser(resultat.artist?.name);
  let note = 0;
  if (t1 && t1 === t2) note += 0.6;
  else if (t1 && t2 && (t2.includes(t1) || t1.includes(t2))) note += 0.4;
  const artistes = nomsArtistes(chanson.artiste);
  if (artistes.some((a) => a === a2)) note += 0.4;
  else if (artistes.some((a) => a && a2 && (a2.includes(a) || a.includes(a2)))) note += 0.3;
  return note;
}

// ---------- Genres ----------

// Genres Deezer (en anglais ou en français) → genres de l'appli (app/src/mood.js).
const REGLES_GENRES = [
  [/chanson francaise|variete francaise|french/, "Variété française"],
  [/rap|hip ?hop/, "Rap / Hip-hop"],
  [/disco/, "Disco / Funk"],
  [/r ?& ?b|rnb|soul/, "R&B / Soul"],
  [/funk/, "Disco / Funk"],
  [/dance|electro|house|techno|edm/, "Dance / Électro"],
  [/rock|metal|punk|alternati|indie|grunge/, "Rock"],
  [/film|jeux|games|kids|enfant|comedie musicale|musical|soundtrack|bande originale/, "Films / Comédies musicales"],
  [/latin|reggaeton|salsa|cumbia/, "Latino"],
  [/reggae/, "Reggae"],
  [/jazz|blues/, "Jazz / Blues"],
  [/country|folk/, "Folk / Country"],
  [/pop/, "Pop"],
];

export function genreAppli(nomDeezer) {
  const n = (nomDeezer || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  for (const [regle, genre] of REGLES_GENRES) if (regle.test(n)) return genre;
  return nomDeezer || null;
}

// L'album peut avoir plusieurs genres (« Pop », « Chanson française »…) : on prend le plus
// précis (une règle autre que « Pop » l'emporte), sinon le premier.
export function choisirGenre(nomsDeezer) {
  const genres = nomsDeezer.map(genreAppli).filter(Boolean);
  return genres.find((g) => g !== "Pop") ?? genres[0] ?? null;
}

// ---------- Appels HTTP ----------

async function deezer(chemin, f) {
  for (let essai = 0; essai < 4; essai++) {
    const r = await f(`${DEEZER}${chemin}`, { headers: { "Accept-Language": "fr" } });
    if (!r.ok) throw new Error(`Deezer ${r.status}`);
    const j = await r.json();
    if (j?.error) {
      // code 4 = trop d'appels : on attend et on réessaie
      if (j.error.code === 4) {
        await attendre(5000);
        continue;
      }
      throw new Error(`Deezer : ${j.error.message || j.error.type}`);
    }
    await attendre(PAUSE_MS);
    return j;
  }
  throw new Error("Deezer : trop d'appels, réessaie plus tard");
}

export async function chercherDeezer(chanson, f) {
  const t = normaliser(chanson.titre);
  const a = nomsArtistes(chanson.artiste)[0] || "";
  const requetes = [`artist:"${a}" track:"${t}"`, `${a} ${t}`, t];
  let meilleur = null;
  for (const q of requetes) {
    if (!q.trim()) continue;
    const j = await deezer(`/search?limit=10&q=${encodeURIComponent(q)}`, f);
    for (const res of j.data ?? []) {
      const note = ressemblance(chanson, res);
      if (!meilleur || note > meilleur.note) meilleur = { note, res };
    }
    if (meilleur?.note >= 0.9) break;
  }
  // Titre ET artiste doivent au moins ressembler, sinon on préfère ne rien dire.
  return meilleur && meilleur.note >= 0.7 ? meilleur.res : null;
}

async function analyserExtrait(urlExtrait, f) {
  const audio = await f(urlExtrait);
  if (!audio.ok) throw new Error(`extrait audio ${audio.status}`);
  const octets = await audio.arrayBuffer();
  const form = new FormData();
  form.append("audioFile", new Blob([octets], { type: "audio/mpeg" }), "extrait.mp3");
  for (let essai = 0; essai < 3; essai++) {
    const r = await f(`${RECCOBEATS}/analysis/audio-features`, { method: "POST", body: form });
    if (r.status === 429) {
      await attendre(Number(r.headers.get("retry-after") || 10) * 1000);
      continue;
    }
    if (!r.ok) throw new Error(`ReccoBeats ${r.status}`);
    return await r.json();
  }
  throw new Error("ReccoBeats : trop d'appels, réessaie plus tard");
}

const entre0et1 = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
const arrondi = (v, n = 3) => (v == null ? null : Math.round(v * 10 ** n) / 10 ** n);

// ---------- Une chanson ----------

// Renvoie { statut: "ok" | "introuvable" | "erreur", genre, annee, tempo, energie, ... }.
export async function enrichirChanson(chanson, { fetch: f = globalThis.fetch } = {}) {
  let trouve;
  try {
    trouve = await chercherDeezer(chanson, f);
  } catch (e) {
    return { statut: "erreur", erreur: e.message };
  }
  if (!trouve) return { statut: "introuvable" };

  const r = {
    statut: "ok",
    deezerId: trouve.id,
    titreTrouve: trouve.title,
    artisteTrouve: trouve.artist?.name ?? null,
    sources: {},
  };
  const erreurs = [];

  let extrait = trouve.preview || null;
  try {
    const piste = await deezer(`/track/${trouve.id}`, f);
    r.isrc = piste.isrc || null;
    extrait = piste.preview || extrait;
    if (piste.bpm > 0) {
      r.tempo = arrondi(piste.bpm, 1);
      r.sources.tempo = "deezer";
    }
    const albumId = piste.album?.id ?? trouve.album?.id;
    const album = albumId ? await deezer(`/album/${albumId}`, f) : null;
    r.genresSource = (album?.genres?.data ?? []).map((g) => g.name);
    r.genre = choisirGenre(r.genresSource);
    if (r.genre) r.sources.genre = "deezer";
    const date = piste.release_date || album?.release_date;
    const annee = date ? Number(String(date).slice(0, 4)) : null;
    if (annee > 1900) r.annee = annee;
  } catch (e) {
    erreurs.push(e.message);
  }

  if (extrait) {
    try {
      const af = await analyserExtrait(extrait, f);
      r.energie = arrondi(entre0et1(af.energy));
      r.dansabilite = arrondi(entre0et1(af.danceability));
      r.valence = arrondi(entre0et1(af.valence));
      if (r.energie != null) r.sources.energie = "reccobeats";
      if (r.tempo == null && af.tempo > 0) {
        r.tempo = arrondi(af.tempo, 1);
        r.sources.tempo = "reccobeats";
      }
    } catch (e) {
      erreurs.push(e.message);
    }
  }

  if (erreurs.length) r.erreur = erreurs.join(" ; ");
  // Rien d'utile trouvé à cause d'une panne : on réessaiera la prochaine fois.
  if (!r.genre && r.tempo == null && r.energie == null && erreurs.length) r.statut = "erreur";
  return r;
}

// ---------- Toute la base ----------

// Enrichit une liste de chansons une par une (pour rester poli avec les services).
// `enregistrer(chanson, resultat)` est appelé après chaque chanson, donc on peut
// interrompre et reprendre plus tard sans rien perdre.
export async function enrichirTout(chansons, { enregistrer, fetch, surProgres } = {}) {
  const etat = { total: chansons.length, faites: 0, ok: 0, introuvables: 0, erreurs: 0 };
  let erreursDeSuite = 0;
  for (const c of chansons) {
    const r = await enrichirChanson(c, { fetch });
    erreursDeSuite = r.statut === "erreur" ? erreursDeSuite + 1 : 0;
    if (erreursDeSuite >= 10)
      throw new Error(`les services ne répondent pas (${r.erreur}). Vérifie ta connexion internet et réessaie plus tard`);
    enregistrer?.(c.id, r);
    etat.faites++;
    if (r.statut === "ok") etat.ok++;
    else if (r.statut === "introuvable") etat.introuvables++;
    else etat.erreurs++;
    surProgres?.(c, r, etat);
  }
  return etat;
}
