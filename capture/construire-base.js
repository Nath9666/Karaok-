// Calcul de la base des soirées, partagé par capture/base.js (fichier base.json)
// et par le serveur (base SQLite). Aucune dépendance.
//
// construireBase(fichiers) : fichiers = [{ id: "2026-12-11_079802", data: <contenu du fichier> }, ...]
// Renvoie l'objet base (voir README.md de capture/ pour son contenu).
//
// Une soirée = une nuit au bar (ouvert de 22h30 à 5h) : elle est datée du jour où elle
// commence, même si elle finit après minuit. Tout ce qui arrive avant midi (heure de Paris)
// compte pour la veille. Les chansons sont rangées dans leur soirée d'après leur heure, pas
// d'après le nom du fichier : un fichier qui couvre deux nuits, ou deux fichiers pour la
// même nuit (capture relancée après minuit), donnent quand même les bonnes soirées.

const TOLERANCE_MS = 60_000; // une chanson peut démarrer quelques ms avant qu'on voie la file bouger

// Identifiant stable d'une chanson : son songId KaraFun, sinon "titre|artiste" en minuscules.
export const cle = (s) =>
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


export const FUSEAU = process.env.KARAOKE_FUSEAU || "Europe/Paris";
const HEURE_COUPURE = 12; // avant midi, on est encore dans la soirée de la veille
const formatJour = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" });

// Date de la soirée (AAAA-MM-JJ) à laquelle appartient un instant : 2026-12-14 à 01h30 → 2026-12-13.
export function dateSoiree(instant = new Date()) {
  const t = new Date(instant);
  if (Number.isNaN(t.getTime())) return null;
  return formatJour.format(new Date(t.getTime() - HEURE_COUPURE * 3600_000));
}

// Redécoupe les fichiers de capture en soirées (une par nuit et par session KaraFun).
export function regrouperParSoiree(fichiers) {
  const nuits = new Map(); // "date_session" -> soirée
  const nuit = (date, session) => {
    const id = `${date}_${session ?? "inconnue"}`;
    if (!nuits.has(id))
      nuits.set(id, { id, data: { date, session, debut: null, majLe: null, chantees: [], _ajouts: [], fileActuelle: [], enCours: null, _suivi: "aucun" } });
    return nuits.get(id).data;
  };
  const rangSuivi = { aucun: 0, photos: 1, complet: 2 };
  const etendre = (d, t) => {
    if (!t) return;
    if (!d.debut || t < d.debut) d.debut = t;
    if (!d.majLe || t > d.majLe) d.majLe = t;
  };

  const parMaj = [...fichiers].sort((a, b) => (a.data.majLe ?? "").localeCompare(b.data.majLe ?? ""));
  for (const { id, data } of parMaj) {
    const session = data.session ?? id.split("_")[1] ?? null;
    const dateFichier = data.date ?? id.slice(0, 10);
    const dateDe = (t) => (t ? dateSoiree(t) : null) ?? dateFichier;
    const suivi = data.evenementsFile?.length ? "complet" : data.historiqueFile?.length ? "photos" : "aucun";
    const touchees = new Set();

    for (const c of data.chantees ?? []) {
      const d = nuit(dateDe(c.demarreeA), session);
      d.chantees.push(c);
      etendre(d, c.demarreeA);
      touchees.add(d);
    }
    for (const a of ajoutsEnFile(data)) {
      const d = nuit(dateDe(a.a), session);
      d._ajouts.push(a);
      etendre(d, a.a);
      touchees.add(d);
    }
    // La file et la chanson en cours appartiennent à la dernière nuit de ce fichier.
    const derniere = [...touchees].sort((a, b) => a.date.localeCompare(b.date)).at(-1) ?? nuit(dateDe(data.majLe ?? data.debut), session);
    derniere.fileActuelle = data.fileActuelle ?? [];
    derniere.enCours = data.enCours ?? null;
    if (!derniere.debut) derniere.debut = data.debut ?? null;
    if (data.majLe && (!derniere.majLe || data.majLe > derniere.majLe)) derniere.majLe = data.majLe;
    for (const d of [...touchees, derniere]) if (rangSuivi[suivi] > rangSuivi[d._suivi]) d._suivi = suivi;
  }

  for (const { data } of nuits.values()) {
    data.chantees.sort((a, b) => (a.demarreeA ?? "").localeCompare(b.demarreeA ?? ""));
    data._ajouts.sort((a, b) => (a.a ?? "").localeCompare(b.a ?? ""));
  }
  // Une nuit sans aucune chanson (capture lancée pour rien) n'est pas une soirée.
  return [...nuits.values()]
    .filter(({ data }) => data.chantees.length || data._ajouts.length || data.fileActuelle.length || data.enCours)
    .sort((a, b) => a.id.localeCompare(b.id) || (a.data.majLe ?? "").localeCompare(b.data.majLe ?? ""));
}

export function construireBase(fichiers) {
  const soirees = regrouperParSoiree(fichiers);
  // La dernière capture (pour « maintenant ») = la soirée mise à jour le plus récemment.
  const plusRecente = [...soirees].sort((a, b) => (a.data.majLe ?? "").localeCompare(b.data.majLe ?? "")).at(-1);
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
    const date = data.date;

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
    for (const s of data._ajouts) {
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
      suiviFile: data._suivi,
    });
  }

  // ---------- Ce qui se passe « maintenant » (dernière capture) ----------
  const derniere = plusRecente?.data;
  const enCours = derniere?.enCours ?? null; // noté par probe.js depuis la v0.3
  const maintenant = {
    soiree: plusRecente?.id ?? null,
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
  return base;
}
