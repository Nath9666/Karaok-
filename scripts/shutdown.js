import child_process from "child_process";
const { execSync } = child_process;

const cible = new Date();
cible.setHours(5, 30, 0, 0);
if (cible <= new Date()) cible.setDate(cible.getDate() + 1); // déjà passé 5h30 → demain

const secondes = Math.round((cible - Date.now()) / 1000);
console.log(
    `Arrêt prévu à ${cible.toLocaleString("fr-FR")} (dans ${secondes} s)`,
);
execSync(`shutdown /s /f /t ${secondes}`, { stdio: "inherit" });
