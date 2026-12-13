// Usage : node base.js
// Construit la base de données des soirées (base.json) à partir de tous les fichiers
// soirees/*.json produits par probe.js, et la copie dans ../app/public/ (l'appli la lit).
//
// Les fichiers de soirée restent la source de vérité : base.json est entièrement
// recalculée à chaque lancement, on peut donc la régénérer sans rien perdre.
//
// Contenu de base.json :
//   - maintenant : ce qui est en lecture et la file d'attente lors de la dernière capture
//   - chansons   : une fiche par chanson (chantée OU seulement mise en file), avec ses compteurs
//   - chanteurs  : qui chante quoi
//   - soirees    : le résumé de chaque soirée
//   - passages   : l'historique de chaque chanson lancée (qui, quand, quelle soirée)
//   - demandes   : l'historique de chaque ajout dans la file, et ce qu'il est devenu
//                  (chantee, en_file, ou pas_chantee = retirée ou jamais lancée)
// Aucune dépendance (Node 18+).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "soirees";
const SORTIE = "base.json";
const SORTIE_APP = join("..", "app", "public", "base.json");
const TOLERANCE_MS = 60_000; // une chanson peut démarrer quelques ms avant qu'on voie la file bouger

const fichiers = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();
if (!fichiers.length) {
  console.error(`Aucun fichier dans ${DIR}/. Lance probe.js d'abord.`);
  process.exit(1);
}

// Identifiant stable d'une chanson : son songId KaraFun, sinon "titre|artiste" en minuscules.
const cle = (s) =>
  s.songId != null ? String(s.songId) : `t:${(s.titre || "").toLowerCase()}|${(s.artiste || "").toLowerCase()}`;
const nom = (n) => (typeof n === "string" && n.trim() ? n.trim() : null);

// Ajouts dans la file d'une soirée, quel que soit le format enregistré par probe.js :
//   - evenementsFile (format actuel) : les "ajouts" sont notés directement
//   - historiqueFile (ancien, photos complètes) : on compare deux photos consécutives
//   - sinon (très ancien) : rien de fiable, on ne compte que la dernière file
function ajoutsEnFile(data) {
  if (data.evenementsFile?.length) {
    return data.evenementsFile.flatMap((e) => (e.ajouts ?? []).map((s) => ({ ...s, a: e.a })));
  }
  if (data.historiqueFile?.length) {
    const ajouts = [];
    let avant = new Map(); // cle -> nombre d'exemplaires dans la photo précédente
    for (const { a, file } of data.historiqueFile) {
      const apres = new Map();
      for (const s of file) {
        const k = cle(s);
        apres.set(k, (apres.get(k) || 0) + 1);
        if (apres.get(k) > (avant.get(k) || 0)) ajouts.push({ ...s, a });
      }
      avant = apres;
    }
    return ajouts;
  }
  return (data.fileActuelle ?? []).map((s) => ({ ...s, a: data.majLe ?? null }));
}

// ---------- Lecture des soirées ----------
const soirees = [];
for (const f of fichiers) {
  try {
    const data = JSON.parse(readFileSync(join(DIR, f), "utf8"));
    soirees.push({ fichier: f, data, id: f.replace(/\.json$/, "") });
  } catch (e) {
    console.error(`Fichier ignoré (illisible) : ${f} — ${e.message}`);
  }
}

const chansons = new Map(); // cle -> fiche
function fiche(s) {
  const k = cle(s);
  if (!chansons.has(k)) {
    chansons.set(k, {
      id: k,
      songId: s.songId ?? null,
      titre: s.titre ?? null,
      artiste: s.artiste ?? null,
      statut: null, // "en_lecture" | "en_file" | null (d'après la dernière capture)
      foisChantee: 0,
      foisAjouteeEnFile: 0,
      foisPasChantee: 0, // mise en file mais jamais lancée (retirée, ou soirée finie avant)
      foisDemandee: 0, // nombre de fois où quelqu'un a voulu la chanter = chantée + pas chantée + encore en file
      soirees: new Set(),
      chanteurs: {},
      premiere: null,
      derniere: null,
    });
  }
  const c = chansons.get(k);
  c.titre ??= s.titre ?? null;
  c.artiste ??= s.artiste ?? null;
  return c;
}

const passages = [];
const demandes = [];
const resumes = [];

for (const { id, data } of soirees) {
  const date = data.date ?? id.slice(0, 10);

  const chantees = (data.chantees ?? []).map((s) => ({
    soiree: id,
    demarreeA: s.demarreeA ?? null,
    chanson: cle(s),
    chanteur: nom(s.chanteur),
    _s: s,
    _apparie: false,
  }));

  for (const p of chantees) {
    const c = fiche(p._s);
    c.foisChantee++;
    c.soirees.add(date);
    if (p.chanteur) c.chanteurs[p.chanteur] = (c.chanteurs[p.chanteur] || 0) + 1;
    const t = p.demarreeA ?? date;
    if (!c.premiere || t < c.premiere) c.premiere = t;
    if (!c.derniere || t > c.derniere) c.derniere = t;
  }

  // Chaque ajout en file est rapproché du passage qui l'a suivi (même entrée de file
  // si on la connaît, sinon même chanson lancée ensuite), pour savoir ce qu'il est devenu.
  const fileFin = new Set((data.fileActuelle ?? []).map((s) => s.itemId ?? cle(s)));
  for (const s of ajoutsEnFile(data)) {
    const k = cle(s);
    const tAjout = s.a ? Date.parse(s.a) - TOLERANCE_MS : -Infinity;
    const p =
      (s.itemId && chantees.find((p) => !p._apparie && p._s.queueItemId === s.itemId)) ||
      chantees.find(
        (p) => !p._apparie && p.chanson === k && (!p.demarreeA || Date.parse(p.demarreeA) >= tAjout),
      );
    let devenir = "pas_chantee";
    if (p) {
      p._apparie = true;
      devenir = "chantee";
    } else if (fileFin.has(s.itemId ?? k)) {
      devenir = "en_file";
    }
    const c = fiche(s);
    c.foisAjouteeEnFile++;
    c.soirees.add(date);
    if (devenir === "pas_chantee") c.foisPasChantee++;
    demandes.push({
      soiree: id,
      ajouteeA: s.a ?? null,
      chanson: k,
      chanteur: nom(s.chanteur),
      devenir,
      chanteeA: p?.demarreeA ?? null,
    });
  }

  for (const p of chantees) passages.push({ soiree: p.soiree, demarreeA: p.demarreeA, chanson: p.chanson, chanteur: p.chanteur });

  const chanteursSoiree = new Set(chantees.map((p) => p.chanteur).filter(Boolean));
  resumes.push({
    id,
    date,
    session: data.session ?? null,
    debut: data.debut ?? null,
    fin: data.majLe ?? null,
    nbChantees: chantees.length,
    nbChansonsDifferentes: new Set(chantees.map((p) => p.chanson)).size,
    nbAjoutsEnFile: demandes.filter((d) => d.soiree === id).length,
    nbChanteurs: chanteursSoiree.size,
    suiviFile: data.evenementsFile?.length ? "complet" : data.historiqueFile?.length ? "photos" : "aucun",
  });
}

// ---------- Ce qui se passe « maintenant » (dernière capture) ----------
const derniere = soirees.at(-1)?.data;
const enCours = derniere?.enCours ?? null; // noté par probe.js depuis la v0.3
const maintenant = {
  soiree: soirees.at(-1)?.id ?? null,
  majLe: derniere?.majLe ?? null,
  enLecture: enCours
    ? { chanson: cle(enCours), titre: enCours.titre, artiste: enCours.artiste, chanteur: nom(enCours.chanteur), depuis: enCours.demarreeA ?? null }
    : null,
  file: (derniere?.fileActuelle ?? []).map((s, i) => ({
    position: i + 1,
    chanson: cle(s),
    titre: s.titre,
    artiste: s.artiste,
    chanteur: nom(s.chanteur),
  })),
};
for (const s of derniere?.fileActuelle ?? []) fiche(s).statut = "en_file";
if (enCours) fiche(enCours).statut = "en_lecture";

// ---------- Fiches finales ----------
const liste = [...chansons.values()]
  .map((c) => {
    const enFile = demandes.filter((d) => d.chanson === c.id && d.devenir === "en_file").length;
    // Une chanson chantée sans être passée par notre suivi de file compte quand même comme une demande.
    const foisDemandee = c.foisChantee + c.foisPasChantee + enFile;
    return { ...c, foisDemandee, soirees: [...c.soirees].sort(), nbSoirees: c.soirees.size };
  })
  .sort(
    (a, b) =>
      b.foisDemandee - a.foisDemandee ||
      b.foisChantee - a.foisChantee ||
      (a.titre || "").localeCompare(b.titre || ""),
  );

const parChanteur = new Map();
for (const p of passages) {
  if (!p.chanteur) continue;
  if (!parChanteur.has(p.chanteur)) parChanteur.set(p.chanteur, { nom: p.chanteur, nbPassages: 0, soirees: new Set(), chansons: {} });
  const ch = parChanteur.get(p.chanteur);
  ch.nbPassages++;
  ch.soirees.add(p.soiree);
  ch.chansons[p.chanson] = (ch.chansons[p.chanson] || 0) + 1;
}
const chanteurs = [...parChanteur.values()]
  .map((ch) => ({
    nom: ch.nom,
    nbPassages: ch.nbPassages,
    nbSoirees: ch.soirees.size,
    chansons: Object.entries(ch.chansons)
      .map(([chanson, fois]) => ({ chanson, fois }))
      .sort((a, b) => b.fois - a.fois),
  }))
  .sort((a, b) => b.nbPassages - a.nbPassages || a.nom.localeCompare(b.nom));

const base = {
  version: 1,
  genereLe: new Date().toISOString(),
  resume: {
    nbSoirees: resumes.length,
    nbChansons: liste.length,
    nbPassages: passages.length,
    nbDemandes: demandes.length,
    nbChanteurs: chanteurs.length,
  },
  maintenant,
  chansons: liste,
  chanteurs,
  soirees: resumes,
  passages,
  demandes,
};

const json = JSON.stringify(base, null, 2);
writeFileSync(SORTIE, json);
if (existsSync(join("..", "app", "public"))) {
  writeFileSync(SORTIE_APP, json);
  console.log(`Copié aussi dans ${SORTIE_APP}`);
}

const r = base.resume;
console.log(
  `${r.nbSoirees} soirée(s), ${r.nbChansons} chansons, ${r.nbPassages} passages, ${r.nbDemandes} ajouts en file, ${r.nbChanteurs} chanteurs → ${SORTIE}`,
);
console.log("\nTop 10 des plus demandées (chantées + mises en file) :");
for (const c of liste.slice(0, 10))
  console.log(`  ${c.foisDemandee}× demandée, ${c.foisChantee}× chantée  ${c.titre} - ${c.artiste}`);
if (maintenant.enLecture) console.log(`\nEn lecture : ${maintenant.enLecture.titre} - ${maintenant.enLecture.artiste}`);
if (maintenant.file.length) console.log(`File d'attente : ${maintenant.file.length} chanson(s)`);
