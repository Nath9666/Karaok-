# Karaoké

Outils pour construire des playlists karaoké à partir des soirées KaraFun.

Le projet a deux parties :

## `capture/` — récupérer les soirées
Scripts Node (sans dépendance, Node 22+) qui écoutent une session KaraFun Remote
et enregistrent ce qui est chanté.
- `probe.js <code> [HH:MM|now]` : se connecte à une session et enregistre la soirée dans `soirees/`.
- `base.js` : regroupe toutes les soirées dans une base `base.json` (chansons chantées et mises en file,
  passages, demandes, chanteurs, soirées, et ce qui est en lecture) et la copie dans `app/public/`.

Voir `capture/NOTES.md` pour le détail de l'API KaraFun (non officielle).

## `app/` — l'appli
Appli React (Vite) qui lit `app/public/base.json` (produit par `capture/base.js`).
Cinq écrans, pensés pour les étapes de la feuille de route :
- **Ce soir** : session KaraFun Remote (en lecture, file, déjà chanté, similaires).
- **Suggestions** : par mood (énergie, tempo, genres, ambiances) ou à partir d'une chanson.
- **Soirées** : historique, déroulé de chaque soirée, chanteurs, profil de mood.
- **Catalogue** : toutes les chansons, recherche, tri, filtres.
- **Spotify** : une playlist par soirée (« Karaoké du 12/12 ») et une par mood.

Ce qui n'est pas encore branché (connexion en direct, genre/tempo/énergie,
export Spotify) est affiché avec un badge « Bientôt · étape N ». Les champs
`genre`, `tempo` (BPM) et `energie` (0 à 1) d'une chanson sont déjà lus par
l'appli s'ils sont présents dans `base.json`.

```
cd app
npm install
npm run dev
```

## Prochaines étapes
- Suggestions par mood (énergie, tempo, genre) et par chanson de départ.
- Export des playlists vers Spotify.
- Hébergement (Next.js / Vercel) pour ne plus avoir à laisser un PC allumé.
