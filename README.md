# Karaoké

Outils pour construire des playlists karaoké à partir des soirées KaraFun.

Le projet a deux parties :

## `capture/` — récupérer les soirées
Scripts Node (sans dépendance, Node 22+) qui écoutent une session KaraFun Remote
et enregistrent ce qui est chanté.
- `probe.js <code> [HH:MM|now]` : se connecte à une session et enregistre la soirée dans `soirees/`.
- `catalogue.js` : regroupe toutes les soirées dans `catalogue.json` (et le copie dans `app/public/`).

Voir `capture/NOTES.md` pour le détail de l'API KaraFun (non officielle).

## `app/` — explorer les soirées
Appli React (Vite) qui affiche le catalogue des chansons chantées : recherche, tri,
filtre par chanteur. Lit `app/public/catalogue.json`.

```
cd app
npm install
npm run dev
```

## Prochaines étapes
- Suggestions par mood (énergie, tempo, genre) et par chanson de départ.
- Export des playlists vers Spotify.
- Hébergement (Next.js / Vercel) pour ne plus avoir à laisser un PC allumé.
