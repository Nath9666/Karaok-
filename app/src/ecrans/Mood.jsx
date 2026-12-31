import { useMemo, useState } from "react";
import { AMBIANCES, GENRES, TEMPOS, classeParDepart, classeParMood } from "../mood.js";
import { pluriel } from "../donnees.js";
import { Carte, LigneChanson, Pochette, Vide } from "../ui/composants.jsx";
import { ExportSpotify } from "../ui/ExportSpotify.jsx";
import { aller } from "../donnees.js";

// Deux façons d'obtenir des suggestions : choisir un mood (énergie, tempo,
// genres) ou partir d'une chanson. URL : #/mood ou #/mood/depart/<id>.
export default function Mood({ base, param }) {
  const departId = param?.startsWith("depart/") ? param.slice(7) : null;
  const mode = param?.startsWith("depart") ? "depart" : "mood";

  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Suggestions</p>
          <h1>Qu'est-ce qu'on chante ?</h1>
        </div>
      </header>

      <div className="segment" role="tablist">
        <button role="tab" aria-selected={mode === "mood"} className={mode === "mood" ? "actif" : ""} onClick={() => aller("mood")}>
          ✨ Par mood
        </button>
        <button role="tab" aria-selected={mode === "depart"} className={mode === "depart" ? "actif" : ""} onClick={() => aller("mood", departId ? `depart/${departId}` : "depart")}>
          🎯 À partir d'une chanson
        </button>
      </div>

      <BandeauEnrichissement base={base} />

      {mode === "mood" ? <ParMood base={base} /> : <ParDepart base={base} departId={departId} />}
    </div>
  );
}

// Dit si genre, tempo et énergie sont connus, et comment les obtenir sinon.
function BandeauEnrichissement({ base }) {
  const total = base.chansons.length;
  if (total && base.enrichies >= total * 0.9) return null;
  return (
    <div className="bandeau">
      <span>
        {base.enrichies === 0 ? (
          <>Genre, tempo et énergie ne sont pas encore connus. </>
        ) : (
          <>Genre, tempo et énergie connus pour {base.enrichies} chansons sur {total}. </>
        )}
        {base.source === "serveur" ? (
          <>Lance <code>npm run enrichir</code> à la racine du projet pour compléter, puis recharge la page.</>
        ) : (
          <>Lance le serveur (<code>npm run dev</code> à la racine du projet) puis <code>npm run enrichir</code>.</>
        )}{" "}
        En attendant, le classement utilise aussi ce que disent vos soirées : popularité et chanteurs en commun.
      </span>
    </div>
  );
}

function ParMood({ base }) {
  const [ambiance, setAmbiance] = useState(null);
  const [energie, setEnergie] = useState(0.6);
  const [tempo, setTempo] = useState(null);
  const [genres, setGenres] = useState([]);

  const choisirAmbiance = (a) => {
    setAmbiance(a.id);
    setEnergie(a.energie);
    setTempo(a.tempo);
    setGenres(a.genres);
  };
  const basculeGenre = (g) => {
    setAmbiance(null);
    setGenres((gs) => (gs.includes(g) ? gs.filter((x) => x !== g) : [...gs, g]));
  };

  const resultats = useMemo(() => classeParMood(base.chansons, { energie, tempo, genres }).slice(0, 30), [base, energie, tempo, genres]);
  const nomMood = AMBIANCES.find((a) => a.id === ambiance)?.label || "Mon mood";

  return (
    <div className="deux-colonnes">
      <aside className="panneau">
        <Carte titre="Ambiances">
          <div className="ambiances">
            {AMBIANCES.map((a) => (
              <button key={a.id} className={`ambiance ${ambiance === a.id ? "actif" : ""}`} onClick={() => choisirAmbiance(a)}>
                <span className="ambiance-emoji">{a.emoji}</span>
                {a.label}
              </button>
            ))}
          </div>
        </Carte>

        <Carte titre="Réglages fins">
          <div className="reglage">
            <div className="reglage-entete">
              <label htmlFor="energie">Énergie</label>
              <span className="muet petit">{energie < 0.35 ? "Posée" : energie < 0.7 ? "Entraînante" : "Explosive"}</span>
            </div>
            <input
              id="energie"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={energie}
              onChange={(e) => {
                setAmbiance(null);
                setEnergie(Number(e.target.value));
              }}
              style={{ "--val": `${energie * 100}%` }}
            />
            <div className="reglage-bornes"><span>😌</span><span>🔥</span></div>
          </div>

          <div className="reglage">
            <div className="reglage-entete"><span>Tempo</span></div>
            <div className="choix">
              {TEMPOS.map((t) => (
                <button
                  key={t.id}
                  className={`puce-choix ${tempo === t.id ? "actif" : ""}`}
                  onClick={() => {
                    setAmbiance(null);
                    setTempo(tempo === t.id ? null : t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="reglage">
            <div className="reglage-entete">
              <span>Genres</span>
              {genres.length > 0 && <button className="lien" onClick={() => setGenres([])}>Effacer</button>}
            </div>
            <div className="choix">
              {GENRES.map((g) => (
                <button key={g} className={`puce-choix ${genres.includes(g) ? "actif" : ""}`} onClick={() => basculeGenre(g)}>
                  {g}
                </button>
              ))}
            </div>
          </div>
        </Carte>
      </aside>

      <section>
        <div className="resultats-entete">
          <div>
            <h2>{nomMood}</h2>
            <p className="muet petit">{pluriel(resultats.length, "suggestion")}, {base.enrichies ? "classées par correspondance" : "classement provisoire"}</p>
          </div>
          <ExportSpotify cle={`suggestions:${ambiance || "perso"}`} nom={`Karaoké · ${nomMood}`} description="Suggestions karaoké choisies selon le mood (énergie, tempo, genres)." chansons={resultats.map((r) => r.c)} />
        </div>
        <div className="liste">
          {resultats.map(({ c, mood }, i) => (
            <LigneChanson
              key={c.id}
              c={c}
              rang={i + 1}
              onClick={() => aller("mood", `depart/${c.id}`)}
              droite={mood == null ? <span className="muet petit">{c.foisDemandee}× demandée</span> : <Correspondance score={mood} />}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function Correspondance({ score }) {
  const pct = Math.round(Math.min(1, score) * 100);
  return (
    <span className="correspondance" title={`Correspondance ${pct} %`}>
      <span className="jauge"><span style={{ width: `${pct}%` }} /></span>
    </span>
  );
}

function ParDepart({ base, departId }) {
  const [q, setQ] = useState("");
  const depart = departId ? base.parId.get(departId) : null;

  const propositions = useMemo(() => {
    const mots = q.trim().toLowerCase();
    if (!mots) return [...base.chansons].sort((a, b) => b.foisDemandee - a.foisDemandee).slice(0, 8);
    return base.chansons.filter((c) => `${c.titre} ${c.artiste}`.toLowerCase().includes(mots)).slice(0, 8);
  }, [base, q]);

  const resultats = useMemo(() => (depart ? classeParDepart(base, depart).slice(0, 25) : []), [base, depart]);

  if (!depart) {
    return (
      <Carte titre="Choisis une chanson de départ">
        <input className="recherche grande" autoFocus placeholder="Titre ou artiste…" value={q} onChange={(e) => setQ(e.target.value)} />
        <p className="muet petit">{q ? "Résultats" : "Les plus demandées"}</p>
        <div className="liste">
          {propositions.map((c) => (
            <LigneChanson key={c.id} c={c} onClick={() => aller("mood", `depart/${c.id}`)} />
          ))}
        </div>
        {propositions.length === 0 && <Vide icone="🔍" titre="Aucune chanson trouvée">Seules les chansons déjà passées en soirée sont connues pour l'instant.</Vide>}
      </Carte>
    );
  }

  return (
    <>
      <Carte className="depart">
        <div className="scene-contenu">
          <Pochette c={depart} taille={72} />
          <div className="flex-1">
            <p className="surtitre">Chanson de départ</p>
            <div className="scene-titre">{depart.titre}</div>
            <div className="muet">{depart.artiste} · {depart.foisDemandee}× demandée</div>
          </div>
          <button className="btn" onClick={() => aller("mood", "depart")}>Changer</button>
        </div>
      </Carte>
      <div className="resultats-entete">
        <div>
          <h2>Dans la même veine</h2>
          <p className="muet petit">{pluriel(resultats.length, "suggestion")}</p>
        </div>
        <ExportSpotify cle={`depart:${depart.id}`} nom={`Karaoké · Autour de ${depart.titre}`} description={`Chansons karaoké dans la même veine que « ${depart.titre} » (${depart.artiste}).`} chansons={[depart, ...resultats.map((r) => r.c)]} />
      </div>
      <div className="liste">
        {resultats.map(({ c, raisons }, i) => (
          <LigneChanson
            key={c.id}
            c={c}
            rang={i + 1}
            sous={`${c.artiste}${raisons.length ? ` · ${raisons.join(" · ")}` : ""}`}
            onClick={() => aller("mood", `depart/${c.id}`)}
          />
        ))}
      </div>
    </>
  );
}
