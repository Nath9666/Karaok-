import { useEffect, useMemo, useState } from "react";
import { classeParDepart } from "../mood.js";
import { dateLongue, heure, passagesDe, pluriel, nomValide } from "../donnees.js";
import { Bientot, Carte, LigneChanson, Pochette, Vide } from "../ui/composants.jsx";
import { aller } from "../donnees.js";

// Écran « session KaraFun Remote » : ce qui passe, la file, l'historique de la
// soirée et les similaires. « Se connecter » demande au serveur de lancer la capture
// (probe.js) ; pendant qu'elle tourne, l'écran se met à jour toutes les 10 secondes.
export default function CeSoir({ base, recharger }) {
  const m = base.maintenant || { file: [] };
  const derniere = base.soirees[0];
  const [onglet, setOnglet] = useState(m.file.length ? "file" : "historique");
  const capture = base.capture;
  const enDirect = Boolean(capture?.enCours);
  const [code, setCode] = useState(capture?.code || derniere?.session || "");
  const [erreurCapture, setErreurCapture] = useState(null);
  const avecServeur = base.source === "serveur";
  const enrichissementEnCours = Boolean(base.enrichissement?.enCours);

  // Mise à jour régulière pendant la capture ou l'enrichissement.
  useEffect(() => {
    if (!enDirect && !enrichissementEnCours) return;
    const t = setInterval(() => recharger?.().catch(() => {}), 10_000);
    return () => clearInterval(t);
  }, [enDirect, enrichissementEnCours, recharger]);

  async function basculerCapture() {
    setErreurCapture(null);
    try {
      const r = await fetch(enDirect ? "/api/capture/arreter" : "/api/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.erreur || r.status);
      await recharger?.();
    } catch (e) {
      setErreurCapture(e.message);
    }
  }

  const enLecture = m.enLecture ? base.parId.get(m.enLecture.chanson) || m.enLecture : null;
  const historique = useMemo(() => (derniere ? passagesDe(base, derniere.id).reverse() : []), [base, derniere]);
  const reference = enLecture?.id ? enLecture : historique[0]?.c;
  const similaires = useMemo(() => (reference ? classeParDepart(base, reference).slice(0, 8) : []), [base, reference]);

  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Session KaraFun Remote</p>
          <h1>Ce soir</h1>
        </div>
      </header>

      <Carte className="connexion">
        <div className="connexion-ligne">
          <div className={`statut ${enDirect ? "statut-direct" : ""}`}>
            <span className="point" />
            {enDirect ? "En direct" : "Hors ligne"}
          </div>
          <div className="champ-code">
            <label htmlFor="code">Code de session</label>
            <input id="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} disabled={enDirect} inputMode="numeric" maxLength={6} placeholder="079802" />
          </div>
          <button
            className={`btn ${enDirect ? "" : "btn-principal"}`}
            disabled={!avecServeur || (!enDirect && code.length < 4)}
            title={avecServeur ? "" : "Lance le serveur : npm run dev à la racine du projet"}
            onClick={basculerCapture}
          >
            {enDirect ? "Arrêter" : "Se connecter"}
          </button>
        </div>
        <p className="aide">
          {enDirect && capture.journal?.length ? <>{capture.journal.at(-1)} · </> : null}
          {m.majLe ? <>Dernière capture le {dateLongue(m.majLe)} à {heure(m.majLe)}. </> : null}
          {enrichissementEnCours && <>Recherche du genre, du tempo et de l'énergie : {base.enrichissement.faites}/{base.enrichissement.total}… </>}
          {avecServeur ? (
            enDirect ? (
              <>Les nouvelles chansons reçoivent leur genre, leur tempo et leur énergie automatiquement.</>
            ) : (
              <>Entre le code affiché dans KaraFun et connecte-toi : la soirée est enregistrée et chaque nouvelle chanson est enrichie automatiquement.</>
            )
          ) : (
            <>Le serveur ne tourne pas : lance <code>npm run dev</code> à la racine du projet pour te connecter depuis ici.</>
          )}
        </p>
        {erreurCapture && <p className="erreur">{erreurCapture}</p>}
      </Carte>

      <Carte className={`scene ${enLecture ? "" : "scene-vide"}`}>
        {enLecture ? (
          <div className="scene-contenu">
            <Pochette c={enLecture} taille={88} />
            <div>
              <p className="surtitre">▶ En lecture</p>
              <div className="scene-titre">{enLecture.titre}</div>
              <div className="muet">{enLecture.artiste}{m.enLecture.chanteur ? ` · chanté par ${m.enLecture.chanteur}` : ""}</div>
            </div>
          </div>
        ) : (
          <Vide icone="🎶" titre="Rien en lecture">
            Quand une session est suivie, la chanson en cours s'affiche ici.
          </Vide>
        )}
      </Carte>

      <div className="onglets" role="tablist">
        {[
          ["file", `File d'attente${m.file.length ? ` (${m.file.length})` : ""}`],
          ["historique", `Déjà chanté${historique.length ? ` (${historique.length})` : ""}`],
          ["similaires", "Similaires"],
        ].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={onglet === id} className={onglet === id ? "actif" : ""} onClick={() => setOnglet(id)}>
            {label}
          </button>
        ))}
      </div>

      {onglet === "file" &&
        (m.file.length ? (
          <div className="liste">
            {m.file.map((s) => {
              const c = base.parId.get(s.chanson) || s;
              return <LigneChanson key={s.position} c={c} rang={s.position} droite={nomValide(s.chanteur) && <span className="puce">{s.chanteur}</span>} />;
            })}
          </div>
        ) : (
          <Vide icone="📭" titre="La file est vide">Les chansons ajoutées depuis KaraFun Remote apparaîtront ici, dans l'ordre de passage.</Vide>
        ))}

      {onglet === "historique" &&
        (historique.length ? (
          <>
            <p className="muet petit">
              Soirée du {dateLongue(derniere.date + "T12:00:00")} · {pluriel(historique.length, "chanson")} ·{" "}
              <a href={`#/soirees/${derniere.id}`}>voir la soirée</a>
            </p>
            <div className="liste">
              {historique.map((p) => (
                <LigneChanson key={p.demarreeA} c={p.c} rang={heure(p.demarreeA)} droite={nomValide(p.chanteur) && <span className="puce">{p.chanteur}</span>} />
              ))}
            </div>
          </>
        ) : (
          <Vide icone="🕘" titre="Pas encore d'historique">Ce qui a été chanté pendant la soirée s'affichera ici.</Vide>
        ))}

      {onglet === "similaires" && (
        <>
          <div className="bandeau">
            <span>
              Les « similaires » de KaraFun arrivent avec la connexion directe <Bientot etape={2} />. En attendant,
              suggestions tirées de vos soirées {reference ? <>autour de <strong>{reference.titre}</strong></> : null}.
            </span>
          </div>
          {similaires.length ? (
            <div className="liste">
              {similaires.map(({ c, raisons }) => (
                <LigneChanson key={c.id} c={c} sous={`${c.artiste}${raisons.length ? ` · ${raisons.join(" · ")}` : ""}`} onClick={() => aller("mood", `depart/${c.id}`)} />
              ))}
            </div>
          ) : (
            <Vide icone="🔍" titre="Aucune référence">Lance une chanson pour voir des titres proches.</Vide>
          )}
        </>
      )}
    </div>
  );
}
