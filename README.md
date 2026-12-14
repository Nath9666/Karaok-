# Karaoké

Outils pour construire des playlists karaoké à partir des soirées KaraFun.

Le projet a trois parties :
- `capture/` récupère les soirées KaraFun ;
- `serveur/` range tout dans une base de données et trouve le genre, le tempo et l'énergie de chaque chanson ;
- `app/` est l'appli (dans le navigateur).

## Lancer l'appli (Windows, Mac ou Linux)

Il faut **Node 22.13 ou plus récent** (`node -v` pour vérifier, sinon https://nodejs.org).
Rien d'autre à installer : la base de données (SQLite) est intégrée à Node. Pas besoin de Docker.

Toutes les commandes se lancent **à la racine du projet** (le dossier qui contient ce README),
dans Git Bash, PowerShell ou un terminal.

```
npm run installer    # une seule fois : installe l'appli
npm run dev          # lance le serveur ET l'appli
```
Puis ouvre http://localhost:5173. `Ctrl+C` arrête tout.

### Trouver genre, tempo et énergie des chansons
Dans un **deuxième** terminal (le premier peut rester sur `npm run dev`) :
```
npm run enrichir
```
Ça prend environ 2 secondes par chanson (une quinzaine de minutes pour 400 chansons).
On peut l'arrêter avec `Ctrl+C` à tout moment : la fois suivante, il reprend là où il en était
et ne refait que les nouvelles chansons. Recharge la page de l'appli pour voir le résultat.
`npm run enrichir -- tout` réessaie aussi les chansons qui n'avaient pas été trouvées.

### Après une soirée
Quand `probe.js` enregistre une soirée dans `capture/soirees/`, le serveur la voit tout seul
et met la base à jour. Lance ensuite `npm run enrichir` pour les nouvelles chansons.

### Toutes les commandes
| Commande | Ce qu'elle fait |
|---|---|
| `npm run installer` | installe l'appli (une seule fois, ou après une mise à jour) |
| `npm run dev` | lance le serveur (port 3001) et l'appli (port 5173) |
| `npm run serveur` | lance seulement le serveur |
| `npm run importer` | relit `capture/soirees/` et remplit la base (le serveur le fait aussi tout seul) |
| `npm run enrichir` | cherche genre, tempo et énergie des chansons pas encore faites |
| `npm run exporter` | écrit `app/public/base.json` avec genre/tempo/énergie, pour utiliser l'appli sans serveur |
| `npm test` | vérifie que le serveur fonctionne (sans internet) |

## `capture/` : récupérer les soirées
Scripts Node (sans dépendance) qui écoutent une session KaraFun Remote
et enregistrent ce qui est chanté.
- `probe.js <code> [HH:MM|now]` : se connecte à une session et enregistre la soirée dans `soirees/`.
- `base.js` : regroupe toutes les soirées dans une base `base.json` (chansons chantées et mises en file,
  passages, demandes, chanteurs, soirées, et ce qui est en lecture) et la copie dans `app/public/`.
  Le calcul lui-même est dans `construire-base.js`, partagé avec le serveur.

Voir `capture/NOTES.md` pour le détail de l'API KaraFun (non officielle).

## `serveur/` : la base de données
Petit serveur Node, sans dépendance, avec une base **SQLite** dans `serveur/karaoke.db`
(un simple fichier, pas versionné dans git).
- Les fichiers `capture/soirees/*.json` restent la source de vérité : à chaque import, les tables
  des soirées sont recalculées depuis ces fichiers. On peut supprimer `karaoke.db` sans rien perdre
  d'autre que l'enrichissement (à relancer).
- Tables : `soirees`, `chansons`, `passages` (chaque chanson chantée), `demandes` (chaque ajout en file),
  `chanteurs`, et `enrichissements` (genre, année, tempo, énergie, dansabilité, valence, ISRC).
- API : `GET /api/base` (toute la base, même format que `base.json` + genre/tempo/énergie),
  `GET /api/sante`, `POST /api/importer`, `GET|POST /api/enrichir`.

D'où viennent genre, tempo et énergie ? L'API Spotify qui donnait ces infos est fermée aux nouvelles
applis depuis novembre 2024. On utilise donc deux services gratuits, sans compte ni clé :
1. **Deezer** : on retrouve la chanson par titre + artiste. Il donne le genre de l'album, l'année,
   souvent le BPM, l'ISRC (code unique de l'enregistrement, utile pour l'export Spotify) et un extrait de 30 s.
2. **ReccoBeats** : il analyse cet extrait de 30 s et calcule l'énergie, la dansabilité, la valence
   (joyeux ou triste) et le tempo quand Deezer ne le connaît pas.

Limites : l'année est celle de la version trouvée sur Deezer (une réédition peut donner une année
plus récente), et le genre est celui de l'album, ramené à la liste de l'appli.

## `app/` : l'appli
Appli React (Vite). Elle lit les données du serveur (`/api/base`) et, si le serveur est arrêté,
le fichier `app/public/base.json`. En bas du menu, « ● Serveur » ou « ○ Fichier » indique d'où
viennent les données.
Cinq écrans :
- **Ce soir** : session KaraFun Remote (en lecture, file, déjà chanté, similaires).
- **Suggestions** : par mood (énergie, tempo, genres, ambiances) ou à partir d'une chanson.
- **Soirées** : historique, déroulé de chaque soirée, chanteurs, profil de mood (énergie, tempo, genres).
- **Catalogue** : toutes les chansons, recherche, tri, filtres.
- **Spotify** : une playlist par soirée (« Karaoké du 12/12 ») et une par mood.

Ce qui n'est pas encore branché (connexion en direct, export Spotify) est affiché avec un badge
« Bientôt · étape N ».

## Prochaines étapes
- Export des playlists vers Spotify (l'ISRC de chaque chanson est déjà en base).
- Docker, puis hébergement (Next.js / Vercel) pour ne plus avoir à laisser un PC allumé.
