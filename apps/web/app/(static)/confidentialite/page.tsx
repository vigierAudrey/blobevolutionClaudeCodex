import { BackBar } from '@/components/BackBar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';
import type { ReactNode } from 'react';

export const revalidate = 300;

export const metadata = {
  title: 'Politique de confidentialité · Blob',
  description: 'Quelles données Blob collecte, pourquoi, combien de temps, et comment exercer tes droits.',
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

const RETENTION: Array<{ what: string; how: string }> = [
  {
    what: 'Compte et profil',
    how: "Tant que le compte existe. Après une demande de suppression : 30 jours pour changer d'avis, puis effacement du nom, de la bio, de la photo et de la position.",
  },
  {
    what: 'Adresse email d’un compte supprimé',
    how: 'Remplacée par une empreinte irréversible 2 ans après la suppression.',
  },
  {
    what: 'Traces conservées après suppression',
    how: 'Effacées 10 ans après la suppression, sauf preuves légales. [À COMPLÉTER : préciser lesquelles et pourquoi]',
  },
  {
    what: 'Dernière recherche de matching',
    how: '1 an sans nouvelle recherche, puis suppression.',
  },
  {
    what: 'Tentatives de connexion (adresse IP sous forme d’empreinte)',
    how: '7 jours si la connexion a réussi, 30 jours sinon.',
  },
  {
    what: 'Journal de sécurité',
    how: '1 an.',
  },
  {
    what: 'Statistiques de visite (si tu les acceptes)',
    how: 'Détail : 90 jours. Totaux par jour : 1 an.',
  },
  {
    what: 'Preuve de ton choix sur les cookies',
    how: '13 mois.',
  },
  {
    what: 'Messages',
    how: 'Tant que la conversation existe ; 90 jours après sa mise à la corbeille.',
  },
  {
    what: 'Notifications dans l’app',
    how: '[À COMPLÉTER : durée de conservation des notifications]',
  },
  {
    what: 'Sessions et liens envoyés par email',
    how: 'Jusqu’à leur expiration (de 15 minutes à 30 jours).',
  },
  {
    what: 'Sauvegardes',
    how: '[À COMPLÉTER : durée de conservation des sauvegardes chiffrées]',
  },
];

export default function ConfidentialitePage() {
  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-8">
      <BackBar fallbackHref="/" />

      <Card>
        <CardHeader>
          <CardTitle>Politique de confidentialité</CardTitle>
          <CardDescription>Dernière mise à jour : [À COMPLÉTER : date de publication]</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 text-sm text-muted-foreground">
          <p>
            Blob met en relation des riders entre eux et avec des pros des sports de glisse. Cette page dit
            quelles données nous utilisons, pourquoi, avec qui, combien de temps, et comment exercer tes droits.
          </p>

          <Section id="pc-responsable" title="1. Qui est responsable">
            <p>
              Responsable du traitement : [À COMPLÉTER : prénom et nom, ou nom de l&apos;association], [À
              COMPLÉTER : adresse].
            </p>
            <p>Contact pour tes données : [À COMPLÉTER : adresse email de contact].</p>
            <p>
              Voir aussi les{' '}
              <Link href="/mentions-legales" className="underline text-primary">
                mentions légales
              </Link>
              .
            </p>
          </Section>

          <Section id="pc-donnees" title="2. Les données que nous utilisons">
            <ul className="list-disc pl-6 space-y-1">
              <li>
                <strong>Compte</strong> : adresse email, mot de passe (stocké chiffré de façon irréversible), type
                de compte (rider ou pro), double authentification si tu l&apos;actives.
              </li>
              <li>
                <strong>Profil rider</strong> : pseudo, bio, sexe, photo, sports et niveaux, distance de recherche,
                position approximative (arrondie à environ 1 km).
              </li>
              <li>
                <strong>Demande de cours</strong> : sport, niveau, date, nombre d&apos;élèves, nom du lieu et point
                sur la carte (arrondi à environ 110 m). Choisis un spot, pas ton domicile.
              </li>
              <li>
                <strong>Profil pro</strong> : nom commercial, bio, photo, tarif, zone d&apos;activité, ville
                affichée, offres.
              </li>
              <li>
                <strong>Utilisation du service</strong> : critères de recherche, profils acceptés ou refusés,
                matchs, messages, invitations, blocages, signalements, demandes de contact.
              </li>
              <li>
                <strong>Notifications</strong> : tes préférences, et l&apos;identifiant de ton appareil si tu
                actives les notifications push.
              </li>
              <li>
                <strong>Sécurité</strong> : sessions de connexion, tentatives de connexion, journal des actions
                sensibles. Ton adresse IP n&apos;y est conservée que sous forme d&apos;empreinte.
              </li>
              <li>
                <strong>Statistiques de visite</strong> : seulement si tu les acceptes, avec un identifiant
                pseudonyme.
              </li>
            </ul>
            <p>Les photos sont nettoyées à l&apos;envoi : les informations cachées (dont la position GPS) sont retirées.</p>
            <p>Aucune donnée de paiement n&apos;est collectée.</p>
          </Section>

          <Section id="pc-finalites" title="3. Pourquoi, et sur quelle base">
            <ul className="list-disc pl-6 space-y-1">
              <li>
                <strong>Faire fonctionner Blob</strong> (compte, matching, messagerie, demandes de cours,
                notifications dans l&apos;app, emails liés au compte) : exécution du contrat (les CGU).
              </li>
              <li>
                <strong>Sécurité et lutte contre les abus</strong> (limitation des tentatives, modération des
                signalements, journal de sécurité) : intérêt légitime à protéger les utilisateurs et le service.
              </li>
              <li>
                <strong>Statistiques de visite, notifications push, page publique d&apos;un pro</strong> :
                consentement, que tu peux retirer à tout moment.
              </li>
              <li>
                <strong>Conservation de preuves</strong> : [À COMPLÉTER : obligation légale ou intérêt légitime,
                selon les données concernées].
              </li>
            </ul>
          </Section>

          <Section id="pc-visibilite" title="4. Qui voit quoi">
            <ul className="list-disc pl-6 space-y-1">
              <li>
                <strong>Les autres riders</strong> voient ton pseudo, ta photo, tes sports et niveaux, et une
                distance arrondie au kilomètre. Jamais ta position exacte.
              </li>
              <li>
                <strong>Les pros de la zone</strong> voient tes demandes de cours, avec le lieu arrondi à environ
                110 m.
              </li>
              <li>
                <strong>Tout le monde</strong> peut voir la page publique d&apos;un pro, seulement si le pro
                l&apos;a activée.
              </li>
              <li>
                <strong>Nous</strong> n&apos;accédons aux messages que pour traiter un signalement.
                [À COMPLÉTER : confirmer cette règle de modération]
              </li>
            </ul>
            <p>Nous ne vendons pas tes données.</p>
          </Section>

          <Section id="pc-prestataires" title="5. Nos prestataires">
            <ul className="list-disc pl-6 space-y-1">
              <li>
                <strong>Hetzner Online</strong> (Allemagne) : hébergement du site, de la base de données et des
                photos.
              </li>
              <li>
                <strong>Brevo</strong> (France) : envoi des emails liés au compte.
              </li>
              <li>
                <strong>Cloudflare</strong> (États-Unis) : acheminement et protection du trafic, stockage des
                sauvegardes (chiffrées avant envoi).
              </li>
              <li>
                <strong>Google Firebase</strong> (États-Unis) : notifications push, seulement si tu les actives.
              </li>
              <li>
                <strong>OpenStreetMap</strong> et <strong>cdnjs</strong> : affichage des cartes. Ton navigateur
                leur envoie ton adresse IP pour charger les images de la carte.
              </li>
            </ul>
            <p>
              Transferts hors de l&apos;Union européenne : [À COMPLÉTER : garanties utilisées pour Cloudflare et
              Google, par exemple Data Privacy Framework ou clauses contractuelles types].
            </p>
          </Section>

          <Section id="pc-durees" title="6. Combien de temps">
            <dl className="space-y-3">
              {RETENTION.map((row) => (
                <div key={row.what}>
                  <dt className="font-medium text-foreground">{row.what}</dt>
                  <dd>{row.how}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="pc-cookies" title="7. Cookies et stockage dans ton navigateur">
            <p>Indispensables (pas de consentement nécessaire) :</p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Cookies de connexion (15 minutes à 30 jours) et de protection des formulaires (24 heures).</li>
              <li>Ton choix sur les cookies, ton thème, tes réglages d&apos;accessibilité et de recherche.</li>
            </ul>
            <p>
              Avec ton accord : statistiques de visite. Aucune publicité n&apos;est affichée. Tu peux changer
              d&apos;avis à tout moment depuis le bandeau cookies.
            </p>
          </Section>

          <Section id="pc-droits" title="8. Tes droits">
            <p>
              Tu peux demander l&apos;accès à tes données, leur correction, leur effacement, leur portabilité, la
              limitation d&apos;un traitement, t&apos;y opposer, et retirer ton consentement.
            </p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Depuis ton profil : export de tes données (fichier JSON) et suppression du compte.</li>
              <li>Par email, même sans compte : [À COMPLÉTER : adresse email de contact].</li>
            </ul>
            <p>Nous répondons dans un délai d&apos;un mois.</p>
            <p>
              Si tu n&apos;es pas satisfait de notre réponse, tu peux saisir la CNIL :{' '}
              <a href="https://www.cnil.fr/fr/plaintes" className="underline text-primary" rel="noopener noreferrer">
                www.cnil.fr/fr/plaintes
              </a>
              .
            </p>
          </Section>

          <Section id="pc-age" title="9. Âge minimum">
            <p>Blob est réservé aux personnes de 18 ans et plus (voir les CGU).</p>
          </Section>

          <Section id="pc-modifs" title="10. Modifications">
            <p>
              En cas de changement important, nous te prévenons par email ou dans l&apos;app avant qu&apos;il
              s&apos;applique.
            </p>
          </Section>

          <div className="pt-4 border-t flex flex-wrap gap-4">
            <Link href="/mentions-legales" className="underline text-primary">
              Mentions légales
            </Link>
            <Link href="/terms" className="underline text-primary">
              CGU
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
