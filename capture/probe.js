// Usage : node probe.js <code_session> [HH:MM|now]
//   - <code_session> : le code de la session KaraFun (ex. 079802)
//   - [HH:MM]        : heure à laquelle lancer la connexion (défaut : tout de suite).
//                      Mettre "now" pour se connecter tout de suite.
//
// Écoute une session KaraFun Remote (API non officielle) et enregistre la soirée
// dans soirees/<date>_<code>.json :
//   - "chantees"       : chaque chanson qui démarre, dans l'ordre, avec qui la chante
//   - "enCours"        : la chanson en lecture en ce moment (null entre deux chansons)
//   - "fileActuelle"   : la file d'attente du moment
//   - "evenementsFile" : l'évolution de la file en léger — à chaque changement, seulement
//                        ce qui a été AJOUTÉ et RETIRÉ (pas une photo complète à chaque fois),
//                        pour que le fichier reste petit même sur une longue soirée.
// Si on relance le script pendant la même soirée (même après minuit) sur la même session,
// il reprend le même fichier.
// Aucune dépendance : Node 22+ (fetch et WebSocket intégrés).
import {
    existsSync,
    mkdirSync,
    readFileSync,
    renameSync,
    writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { dateSoiree } from "./construire-base.js";

const channel = process.argv[2];
if (!channel) {
    console.error("Usage : node probe.js <code_session> [HH:MM|now]");
    process.exit(1);
}
// Sans heure, on démarre tout de suite.
const heureDepart = (process.argv[3] || "now").toLowerCase();

const BASE = `https://www.karafun.fr/${channel}/`;
const HEADERS = {
    "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
};
const PROTOCOL = "kcpj~v3+emuping"; // sous-protocole WebSocket attendu par le serveur KaraFun

// ---------- Fichier JSON de la soirée ----------
const DIR = "soirees";
mkdirSync(DIR, { recursive: true });
// Date de la soirée, pas du jour : le bar ferme à 5h, donc une capture lancée ou relancée
// après minuit (avant midi) continue le fichier de la veille.
const today = dateSoiree(); // AAAA-MM-JJ
const FILE = join(DIR, `${today}_${channel}.json`);

const soiree = existsSync(FILE)
    ? JSON.parse(readFileSync(FILE, "utf8"))
    : {
          session: channel,
          date: today,
          debut: new Date().toISOString(),
          majLe: null,
          chantees: [],
          enCours: null,
          fileActuelle: [],
          evenementsFile: [],
      };
soiree.evenementsFile ??= []; // compat avec les fichiers d'une ancienne version

function save() {
    soiree.majLe = new Date().toISOString();
    const tmp = FILE + ".tmp";
    writeFileSync(tmp, JSON.stringify(soiree, null, 2)); // écriture puis renommage : pas de fichier à moitié écrit
    renameSync(tmp, FILE);
}

// Un élément de file KaraFun : { id, song:{ id:{type,id}, title, artist, options:{singer} } }
const toItem = (item) => ({
    itemId: item.id, // identifiant unique de l'entrée dans la file (permet de suivre ajouts/retraits)
    songId: item.song?.id?.id ?? null,
    titre: item.song?.title,
    artiste: item.song?.artist,
    chanteur: item.song?.options?.singer ?? null,
});

// ---------- Attendre l'heure de départ ----------
function attendreHeureDepart() {
    if (heureDepart === "now") return Promise.resolve();
    const m = heureDepart.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) {
        console.error(`Heure invalide "${heureDepart}", attendu HH:MM ou now.`);
        process.exit(1);
    }
    const cible = new Date();
    cible.setHours(+m[1], +m[2], 0, 0);
    if (cible <= new Date()) return Promise.resolve(); // l'heure est déjà passée aujourd'hui : on démarre
    const attente = cible - new Date();
    const h = Math.floor(attente / 3600000),
        min = Math.round((attente % 3600000) / 60000);
    console.log(
        `En attente jusqu'à ${heureDepart} (dans ${h} h ${min} min). Laisse la fenêtre ouverte. Ctrl+C pour annuler.`,
    );
    // setTimeout plafonne vers 24,8 jours : largement suffisant ici.
    return new Promise((res) => setTimeout(res, attente));
}

let lastCurrentId = soiree.chantees.at(-1)?.queueItemId ?? null;
let fileCourante = (soiree.fileActuelle ?? []).filter((i) => i.itemId); // itemId connus au redémarrage

function handle(msg, ws) {
    switch (msg.type) {
        case "core.PingRequest": // le serveur coupe la connexion si on ne répond pas
            derniereConnexion = Date.now();
            ws.send(
                JSON.stringify({
                    id: msg.id,
                    type: "core.PingResponse",
                    payload: {},
                }),
            );
            break;
        case "core.AuthenticatedEvent":
            derniereConnexion = Date.now();
            console.log(
                `Connecté à la session ${channel}. Enregistrement dans ${FILE}`,
            );
            break;
        case "remote.QueueEvent": {
            const nouvelle = (msg.payload?.queue?.items ?? []).map(toItem);
            const avant = new Set(fileCourante.map((i) => i.itemId));
            const apres = new Set(nouvelle.map((i) => i.itemId));
            const ajouts = nouvelle.filter((i) => !avant.has(i.itemId));
            const retraits = fileCourante.filter((i) => !apres.has(i.itemId));
            fileCourante = nouvelle;
            soiree.fileActuelle = nouvelle;
            // On n'enregistre un événement que si des chansons sont entrées ou sorties.
            // Les simples réordonnancements ne sont pas tracés (c'est ce qui faisait exploser la taille).
            if (ajouts.length || retraits.length) {
                soiree.evenementsFile.push({
                    a: new Date().toISOString(),
                    ajouts,
                    retraits,
                });
            }
            save();
            console.log(
                `\nFile d'attente (${nouvelle.length}) — +${ajouts.length} / -${retraits.length}`,
            );
            for (const s of nouvelle)
                console.log(
                    `  ${s.titre} - ${s.artiste}  [${s.chanteur ?? "?"}]`,
                );
            break;
        }
        case "remote.StatusEvent": {
            const cur = msg.payload?.status?.current;
            if (!cur) {
                // plus rien en lecture (entre deux chansons, ou fin de soirée)
                if (soiree.enCours) {
                    soiree.enCours = null;
                    save();
                }
                break;
            }
            if (cur.id === lastCurrentId) break;
            lastCurrentId = cur.id;
            const item = toItem(cur);
            const entry = {
                songId: item.songId,
                titre: item.titre,
                artiste: item.artiste,
                chanteur: item.chanteur,
                queueItemId: cur.id,
                demarreeA: new Date().toISOString(),
            };
            soiree.chantees.push(entry);
            soiree.enCours = entry;
            save();
            console.log(
                `\n▶ En cours : ${entry.titre} - ${entry.artiste} par ${entry.chanteur}  (${soiree.chantees.length} chantées ce soir)`,
            );
            break;
        }
        case "remote.AppLeftEvent":
            console.log("[KaraFun] Le lecteur a quitté la session.");
            break;
    }
}

// ---------- Connexion ----------
async function getSocketUrl() {
    const res = await fetch(BASE, { headers: HEADERS });
    const html = await res.text();
    // La page contient Settings = {..., "hash":"<32 hex>"} (guillemets parfois échappés en \")
    const hash = html.match(/\\?"hash\\?"\s*:\s*\\?"([a-f0-9]{32})/)?.[1];
    if (!hash) {
        writeFileSync("debug-page.html", html);
        throw new Error(
            `Session introuvable. KaraFun a répondu ${res.status} (${html.length} caractères), page enregistrée dans debug-page.html`,
        );
    }
    const info = await fetch(`${BASE}?type=session_info&hash=${hash}`, {
        headers: HEADERS,
    }).then((r) => r.json());
    if (!info.kcs_url)
        throw new Error("Pas d'URL de connexion renvoyée par KaraFun");
    return info.kcs_url;
}

const ABANDON_MS = 20 * 60 * 1000;
let derniereConnexion = null; // null tant qu'on ne s'est jamais connecté

async function connect() {
    if (derniereConnexion && Date.now() - derniereConnexion > ABANDON_MS) {
        console.log("20 min sans connexion : soirée terminée.");
        save();
        process.exit(0);
    }
    let url;
    try {
        url = await getSocketUrl();
    } catch (e) {
        console.error("Erreur :", e.message, "- nouvel essai dans 15 s");
        return setTimeout(connect, 15000);
    }

    console.log("Connexion…");
    const ws = new WebSocket(url, PROTOCOL);
    ws.addEventListener("message", (ev) => {
        if (typeof ev.data !== "string") return;
        try {
            handle(JSON.parse(ev.data), ws);
        } catch (e) {
            console.error("Message illisible :", e.message);
        }
    });
    ws.addEventListener("close", (ev) => {
        console.log(
            `Connexion fermée (${ev.code} ${ev.reason || ""}). Reconnexion dans 5 s…`,
        );
        setTimeout(connect, 5000);
    });
    ws.addEventListener("error", () => {}); // le "close" qui suit gère la reconnexion
}

process.on("SIGINT", () => {
    save();
    console.log(`\nSoirée enregistrée dans ${FILE}`);
    process.exit(0);
});

await attendreHeureDepart();
connect();

// Titres similaires : simple GET JSON (servira pour les suggestions).
export async function similar(songId, offset = 0) {
    const p = new URLSearchParams({
        type: "song_list",
        filter: `si_${songId}`,
        offset,
        filters: "karaoke",
    });
    const r = await fetch(`${BASE}?${p}`, { headers: HEADERS });
    return (await r.json()).songs; // [{songId,title,artist,duration,key,year,img,isExplicit}]
}
