// Capture d'une soirée KaraFun lancée par le serveur.
// Le serveur démarre capture/probe.js (le même script qu'en ligne de commande) dans un
// processus à part, et garde ses dernières lignes de journal pour l'appli.
// probe.js écrit dans capture/soirees/ ; le serveur voit le fichier changer, réimporte
// et enrichit les nouvelles chansons.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DOSSIER_CAPTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "capture");

let processus = null;
let etat = { enCours: false, code: null, depuis: null, journal: [], fin: null };

const noter = (ligne) => {
  if (!ligne.trim()) return;
  console.log(`[capture] ${ligne}`);
  etat.journal = [...etat.journal, ligne].slice(-20);
};

export const etatCapture = () => ({ ...etat });

export function demarrerCapture(code) {
  if (!/^\d{4,8}$/.test(String(code || ""))) throw new Error("Code de session invalide (des chiffres, ex. 079802)");
  if (processus) {
    if (etat.code === code) return etatCapture();
    arreterCapture();
  }
  etat = { enCours: true, code, depuis: new Date().toISOString(), journal: [], fin: null };
  processus = spawn(process.execPath, ["probe.js", code, "now"], { cwd: DOSSIER_CAPTURE, stdio: ["ignore", "pipe", "pipe"] });
  for (const flux of [processus.stdout, processus.stderr])
    flux.on("data", (d) => String(d).split(/\r?\n/).forEach(noter));
  const p = processus;
  p.on("exit", (code) => {
    if (processus !== p) return;
    processus = null;
    etat = { ...etat, enCours: false, fin: new Date().toISOString() };
    noter(`Capture arrêtée${code ? ` (code ${code})` : ""}.`);
  });
  return etatCapture();
}

export function arreterCapture() {
  if (!processus) return etatCapture();
  // probe.js enregistre à chaque changement : on peut l'arrêter sans rien perdre.
  processus.kill("SIGINT");
  return etatCapture();
}
