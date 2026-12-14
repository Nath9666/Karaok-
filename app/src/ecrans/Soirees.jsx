import { useMemo } from "react";
import { dateCourte, dateLongue, heure, nomPlaylistSoiree, passagesDe, pluriel, nomValide } from "../donnees.js";
import { Bientot, BoutonSpotify, Carte, LigneChanson, Stat, Vide } from "../ui/composants.jsx";

// Historique des soirées : liste à gauche, détail à droite (#/soirees/<id>).
export default function Soirees({ base, param }) {
  const choisie = base.soirees.find((s) => s.id === param) || base.soirees[0];

  return (
    <div className="page">
      <header className="page-entete">
        <div>
          <p className="surtitre">Historique</p>
          <h1>Soirées</h1>
        </div>
      </header>

      {base.soirees.length === 0 ? (
        <Vide icone="📅" titre="Aucune soirée enregistrée">Lance probe.js pendant une soirée KaraFun pour la retrouver ici.</Vide>
      ) : (
        <div className="deux-colonnes soirees">
          <nav className="panneau liste-soirees" aria-label="Soirées">
            {base.soirees.map((s) => (
              <a key={s.id} href={`#/soirees/${s.id}`} className={`soiree-item ${s.id === choisie.id ? "actif" : ""}`}>
                <span className="soiree-date">
                  <span className="soiree-jour">{new Date(s.date + "T12:00:00").getDate()}</span>
                  <span className="soiree-mois">{new Date(s.date + "T12:00:00").toLocaleDateString("fr-FR", { month: "short" })}</span>
                </span>
                <span className="ligne-infos">
                  <span className="ligne-titre">{nomPlaylistSoiree(s)}</span>
                  <span className="ligne-sous">{pluriel(s.nbChantees, "chanson")} · {pluriel(s.nbChanteurs, "chanteur")}</span>
                </span>
              </a>
            ))}
          </nav>
          <DetailSoiree base={base} s={choisie} />
        </div>
      )}
    </div>
  );
}

function DetailSoiree({ base, s }) {
  const passages = useMemo(() => passagesDe(base, s.id), [base, s.id]);
  const duree = s.debut && s.fin ? Math.round((new Date(s.fin) - new Date(s.debut)) / 36e5) : null;
  const topChanteurs = useMemo(() => {
    const n = {};
    for (const p of passages) if (nomValide(p.chanteur)) n[p.chanteur] = (n[p.chanteur] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [passages]);

  return (
    <section className="detail">
      <Carte>
        <div className="detail-entete">
          <div>
            <p className="surtitre">{dateLongue(s.date + "T12:00:00")} · session {s.session}</p>
            <h2 className="grand">{nomPlaylistSoiree(s)}</h2>
          </div>
          <BoutonSpotify nom={nomPlaylistSoiree(s)} />
        </div>
        <div className="stats">
          <Stat valeur={s.nbChantees} label="chansons chantées" />
          <Stat valeur={s.nbChanteurs} label="chanteurs" />
          <Stat valeur={s.nbAjoutsEnFile || "—"} label="ajouts en file" />
          <Stat valeur={duree != null ? `${duree} h` : "—"} label={s.debut ? `de ${heure(s.debut)} à ${heure(s.fin)}` : "durée"} />
        </div>
      </Carte>

      <div className="deux-colonnes inverse">
        <Carte titre="Déroulé de la soirée" action={<span className="muet petit">{pluriel(passages.length, "passage")}</span>}>
          {passages.length ? (
            <div className="liste timeline">
              {passages.map((p) => (
                <LigneChanson key={p.demarreeA} c={p.c} rang={heure(p.demarreeA)} droite={nomValide(p.chanteur) && <span className="puce">{p.chanteur}</span>} />
              ))}
            </div>
          ) : (
            <Vide icone="🕘" titre="Pas de détail">Cette soirée n'a pas de passages enregistrés.</Vide>
          )}
        </Carte>

        <aside className="panneau">
          <Carte titre="Profil de la soirée" action={<Bientot etape={2} />}>
            <ProfilVide label="Énergie moyenne" />
            <ProfilVide label="Tempo moyen" />
            <ProfilVide label="Genres dominants" />
            <p className="aide">Calculé à partir du genre, du tempo et de l'énergie de chaque chanson une fois le backend en place.</p>
          </Carte>
          <Carte titre="Chanteurs les plus actifs">
            {topChanteurs.length ? (
              <ol className="classement">
                {topChanteurs.map(([nom, n]) => (
                  <li key={nom}>
                    <span>{nom}</span>
                    <span className="muet">{n}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muet petit">Aucun nom de chanteur enregistré.</p>
            )}
          </Carte>
          <p className="muet petit centre-texte">Capture du {dateCourte(s.debut)} · suivi de la file : {s.suiviFile}</p>
        </aside>
      </div>
    </section>
  );
}

function ProfilVide({ label }) {
  return (
    <div className="profil">
      <span className="muet petit">{label}</span>
      <span className="jauge jauge-vide"><span /></span>
    </div>
  );
}
