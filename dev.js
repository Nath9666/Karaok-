// npm run dev : lance le serveur (port 3001) ET l'appli (port 5173) dans la même fenêtre.
// npm run dev -- 079802 : lance aussi la capture de la soirée KaraFun 079802.
// Ctrl+C arrête tout.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const vite = join("app", "node_modules", "vite", "bin", "vite.js");
if (!existsSync(vite)) {
  console.error("L'appli n'est pas encore installée. Lance d'abord : npm run installer");
  process.exit(1);
}

const lancer = (nom, args, cwd = ".") => {
  const p = spawn(process.execPath, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const prefixe = (flux, sortie) =>
    flux.on("data", (d) => {
      for (const ligne of String(d).split(/\r?\n/)) if (ligne.trim()) sortie.write(`[${nom}] ${ligne}\n`);
    });
  prefixe(p.stdout, process.stdout);
  prefixe(p.stderr, process.stderr);
  p.on("exit", (code) => {
    console.log(`[${nom}] arrêté (code ${code})`);
    for (const e of enfants) e.kill();
    process.exit(code ?? 0);
  });
  return p;
};

const enfants = [
  lancer("serveur", ["--disable-warning=ExperimentalWarning", join("serveur", "serveur.js"), ...process.argv.slice(2, 3)]),
  lancer("appli", [join("node_modules", "vite", "bin", "vite.js")], "app"),
];

console.log("Ouvre http://localhost:5173 dans ton navigateur (Ctrl+C pour tout arrêter).");
const arreter = () => {
  for (const e of enfants) e.kill();
  process.exit(0);
};
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
