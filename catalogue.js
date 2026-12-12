// Usage : node catalogue.js
// Lit tous les fichiers soirees/*.json produits par probe.js et construit un catalogue
// de toutes les chansons vues, pour mieux s'y repérer. Résultat : catalogue.json.
//
// Pour chaque chanson on regroupe :
//   - foisChantee   : combien de fois elle a vraiment été lancée (toutes soirées confondues)
//   - soirees       : les dates où elle est passée
//   - chanteurs     : qui l'a chantée et combien de fois
//   - foisEnFile    : combien de fois elle a été vue dans une file d'attente (sans forcément passer)
//   - premiere/derniere : première et dernière fois chantée
// Le catalogue est trié par chanson la plus chantée. Aucune dépendance (Node 18+).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "soirees";
const SORTIE = "catalogue.json";

const fichiers = readdirSync(DIR).filter(
    (f) => f.endsWith(".json") && !f.endsWith(".tmp"),
);
if (!fichiers.length) {
    console.error(`Aucun fichier dans ${DIR}/. Lance probe.js d'abord.`);
    process.exit(1);
}

// clé stable d'une chanson : son songId, sinon "titre — artiste" en minuscules
const cle = (s) =>
    s.songId != null
        ? `id:${s.songId}`
        : `t:${(s.titre || "").toLowerCase()}|${(s.artiste || "").toLowerCase()}`;

const chansons = new Map(); // clé -> fiche
function fiche(s) {
    const k = cle(s);
    if (!chansons.has(k)) {
        chansons.set(k, {
            songId: s.songId ?? null,
            titre: s.titre ?? null,
            artiste: s.artiste ?? null,
            foisChantee: 0,
            foisEnFile: 0,
            soirees: new Set(),
            chanteurs: {},
            premiere: null,
            derniere: null,
        });
    }
    const f = chansons.get(k);
    f.songId ??= s.songId ?? null;
    f.titre ??= s.titre ?? null;
    f.artiste ??= s.artiste ?? null;
    return f;
}

let nbSoirees = 0;
for (const nom of fichiers) {
    let data;
    try {
        data = JSON.parse(readFileSync(join(DIR, nom), "utf8"));
    } catch (e) {
        console.error(`Fichier ignoré (illisible) : ${nom} — ${e.message}`);
        continue;
    }
    nbSoirees++;
    const date = data.date ?? nom.slice(0, 10);

    for (const s of data.chantees ?? []) {
        const f = fiche(s);
        f.foisChantee++;
        f.soirees.add(date);
        if (s.chanteur)
            f.chanteurs[s.chanteur] = (f.chanteurs[s.chanteur] || 0) + 1;
        const t = s.demarreeA ?? date;
        if (!f.premiere || t < f.premiere) f.premiere = t;
        if (!f.derniere || t > f.derniere) f.derniere = t;
    }

    // apparitions en file : on prend l'historique si présent, sinon la dernière file
    const files = (
        data.historiqueFile?.length
            ? data.historiqueFile.map((h) => h.file)
            : [data.fileActuelle]
    ).filter(Boolean);
    for (const file of files) for (const s of file) fiche(s).foisEnFile++;
}

const liste = [...chansons.values()]
    .map((f) => ({
        ...f,
        soirees: [...f.soirees].sort(),
        nbSoirees: f.soirees.size,
    }))
    .sort(
        (a, b) =>
            b.foisChantee - a.foisChantee ||
            b.foisEnFile - a.foisEnFile ||
            (a.titre || "").localeCompare(b.titre || ""),
    );

const catalogue = {
    genereLe: new Date().toISOString(),
    nbSoireesLues: nbSoirees,
    nbChansons: liste.length,
    chansons: liste,
};
writeFileSync(SORTIE, JSON.stringify(catalogue, null, 2));

console.log(
    `${nbSoirees} soirée(s) lue(s), ${liste.length} chansons différentes → ${SORTIE}`,
);
console.log("\nTop 10 des plus chantées :");
for (const c of liste.slice(0, 10))
    console.log(`  ${c.foisChantee}×  ${c.titre} - ${c.artiste}`);
