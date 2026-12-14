// Classement des suggestions.
// - Par mood : énergie (0-1), tempo (BPM) et genres.
// - Par chanson de départ : chansons proches.
// Tant que genre/tempo/énergie ne sont pas renseignés (étape 2), on retombe sur
// ce que les données de soirées savent déjà : popularité et chanteurs en commun.

export const GENRES = ["Pop", "Rock", "Variété française", "Rap / Hip-hop", "Dance / Électro", "R&B / Soul", "Disco / Funk", "Ballade", "Années 80", "Années 2000"];

export const TEMPOS = [
  { id: "lent", label: "Lent", min: 0, max: 95 },
  { id: "modere", label: "Modéré", min: 95, max: 120 },
  { id: "rapide", label: "Rapide", min: 120, max: 999 },
];

export const AMBIANCES = [
  { id: "chauffe", emoji: "🔥", label: "Ça chauffe", energie: 0.9, tempo: "rapide", genres: ["Dance / Électro", "Disco / Funk", "Pop"] },
  { id: "refrains", emoji: "🙌", label: "Refrains à hurler", energie: 0.75, tempo: "modere", genres: ["Variété française", "Années 80"] },
  { id: "emotion", emoji: "🥲", label: "Émotion", energie: 0.3, tempo: "lent", genres: ["Ballade", "R&B / Soul"] },
  { id: "rap", emoji: "🎧", label: "Flow", energie: 0.7, tempo: "modere", genres: ["Rap / Hip-hop"] },
  { id: "rock", emoji: "🤘", label: "Rock", energie: 0.85, tempo: "rapide", genres: ["Rock"] },
];

const popularite = (c, max) => (max ? c.foisDemandee / max : 0);

export function classeParMood(chansons, { energie, tempo, genres }) {
  const max = Math.max(1, ...chansons.map((c) => c.foisDemandee));
  const t = TEMPOS.find((x) => x.id === tempo);
  return chansons
    .map((c) => {
      let score = 0;
      let poids = 0;
      if (energie != null && c.energie != null) {
        score += 1 - Math.abs(c.energie - energie);
        poids++;
      }
      if (t && c.tempo != null) {
        score += c.tempo >= t.min && c.tempo < t.max ? 1 : 0.2;
        poids++;
      }
      if (genres.length && c.genre) {
        score += genres.includes(c.genre) ? 1 : 0;
        poids++;
      }
      const mood = poids ? score / poids : null;
      // Le mood prime quand il est connu, la popularité départage.
      const total = mood == null ? popularite(c, max) * 0.5 : mood * 0.8 + popularite(c, max) * 0.2;
      return { c, score: total, mood };
    })
    .sort((a, b) => b.score - a.score);
}

export function classeParDepart(base, depart) {
  const max = Math.max(1, ...base.chansons.map((c) => c.foisDemandee));
  const chanteursDepart = new Set(Object.keys(depart.chanteurs || {}));
  return base.chansons
    .filter((c) => c.id !== depart.id)
    .map((c) => {
      const communs = Object.keys(c.chanteurs || {}).filter((n) => chanteursDepart.has(n));
      let score = communs.length * 0.6 + popularite(c, max) * 0.4;
      if (c.artiste === depart.artiste) score += 0.8;
      if (depart.genre && c.genre === depart.genre) score += 0.6;
      if (depart.energie != null && c.energie != null) score += (1 - Math.abs(c.energie - depart.energie)) * 0.6;
      const raisons = [];
      if (c.artiste === depart.artiste) raisons.push("même artiste");
      if (communs.length) raisons.push(`chantée aussi par ${communs.slice(0, 2).join(", ")}`);
      if (depart.genre && c.genre === depart.genre) raisons.push(c.genre);
      return { c, score, raisons };
    })
    .sort((a, b) => b.score - a.score);
}
