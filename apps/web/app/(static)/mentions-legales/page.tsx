import { BackBar } from '@/components/BackBar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';

export const revalidate = 300;

export const metadata = {
  title: 'Mentions légales · Blob',
  description: 'Éditeur, hébergeur et contact du site Blob (blobsurf.com).',
};

export default function MentionsLegalesPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-8">
      <BackBar fallbackHref="/" />

      <Card>
        <CardHeader>
          <CardTitle>Mentions légales</CardTitle>
          <CardDescription>Dernière mise à jour : [À COMPLÉTER : date de publication]</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 text-sm text-muted-foreground">
          <section className="space-y-2" aria-labelledby="ml-editeur">
            <h2 id="ml-editeur" className="text-lg font-semibold text-foreground">
              Éditeur du site
            </h2>
            <p>
              Le site <strong>blobsurf.com</strong> (Blob) est édité par :
            </p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Nom : [À COMPLÉTER : prénom et nom]</li>
              <li>Adresse : [À COMPLÉTER : adresse postale, ou domiciliation]</li>
              <li>Email : [À COMPLÉTER : adresse email de contact]</li>
              <li>Statut : [À COMPLÉTER : particulier / entreprise individuelle (SIREN) / association]</li>
            </ul>
          </section>

          <section className="space-y-2" aria-labelledby="ml-publication">
            <h2 id="ml-publication" className="text-lg font-semibold text-foreground">
              Responsable de la publication
            </h2>
            <p>[À COMPLÉTER : prénom et nom]</p>
          </section>

          <section className="space-y-2" aria-labelledby="ml-hebergeur">
            <h2 id="ml-hebergeur" className="text-lg font-semibold text-foreground">
              Hébergeur
            </h2>
            <p>
              Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Allemagne —{' '}
              <a href="https://www.hetzner.com" className="underline text-primary" rel="noopener noreferrer">
                www.hetzner.com
              </a>
              .
            </p>
            <p>Localisation du serveur : [À COMPLÉTER : centre de données (Allemagne ou Finlande)]</p>
            <p>
              Le trafic passe par le réseau de Cloudflare, Inc. (protection et acheminement) :{' '}
              <a href="https://www.cloudflare.com" className="underline text-primary" rel="noopener noreferrer">
                www.cloudflare.com
              </a>
              .
            </p>
          </section>

          <section className="space-y-2" aria-labelledby="ml-contact">
            <h2 id="ml-contact" className="text-lg font-semibold text-foreground">
              Contact
            </h2>
            <p>
              Pour toute question, signalement de contenu ou demande concernant vos données personnelles :
              [À COMPLÉTER : adresse email de contact]. Vous n&apos;avez pas besoin d&apos;avoir un compte pour
              écrire.
            </p>
          </section>

          <section className="space-y-2" aria-labelledby="ml-propriete">
            <h2 id="ml-propriete" className="text-lg font-semibold text-foreground">
              Propriété intellectuelle
            </h2>
            <p>
              Le nom Blob, les logos, les textes et le design du site sont protégés. Toute reproduction sans
              autorisation est interdite. Les contenus publiés par les utilisateurs restent leur propriété (voir
              les CGU).
            </p>
            <p>
              Fonds de carte : © les contributeurs d&apos;
              <a
                href="https://www.openstreetmap.org/copyright"
                className="underline text-primary"
                rel="noopener noreferrer"
              >
                OpenStreetMap
              </a>
              .
            </p>
          </section>

          <div className="pt-4 border-t flex flex-wrap gap-4">
            <Link href="/confidentialite" className="underline text-primary">
              Politique de confidentialité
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
