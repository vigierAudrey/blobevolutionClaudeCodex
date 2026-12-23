// ISR with 5min revalidation
export const revalidate = 300;

export const metadata = {
  title: 'Sécurité des sessions · Blob',
};

export default function SessionSafetyPage() {
  return (
    <div className="max-w-3xl mx-auto py-8 px-4">
      <h1 className="break-words text-2xl font-black uppercase tracking-wide sm:text-3xl">Sécurité des sessions</h1>
      <p className="mt-2 text-muted-foreground">
        Dernière mise à jour : 28 décembre 2025 – Version v1.1.0
      </p>

      <section className="mt-6 space-y-4">
        <div className="bg-muted dark:bg-card p-4 rounded-sm border-2 border-border dark:border-border">
          <p className="font-semibold text-foreground dark:text-foreground">
            🔞 L&apos;utilisation de Blob est strictement réservée aux personnes majeures (18 ans et plus).
          </p>
          <p className="mt-2 text-foreground dark:text-foreground text-sm">
            Les sports de glisse comportent des risques. En tant qu&apos;utilisateur majeur, tu es pleinement responsable de tes choix et de ta sécurité.
          </p>
        </div>
        <p>
          Blob est une plateforme de mise en relation pour partager des activités et de bons moments.
          Nous ne sommes ni un organisateur d&apos;activités, ni une agence, ni un assureur.
          Les cours et les sessions se préparent directement entre utilisateurs, sans réservation ni paiement intégrés.
          Les décisions que tu prends, les rencontres que tu effectues et les activités que tu pratiques
          relèvent de ta seule responsabilité.
        </p>
        <p>
          En utilisant la plateforme, tu reconnais et acceptes que:
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>Blob ne fournit aucune assurance ni couverture pour les activités réalisées entre utilisateurs.</li>
          <li>Les utilisateurs organisent et participent aux activités à leurs risques et périls.</li>
          <li>Tu es responsable d’évaluer les conditions (météo, niveau technique, équipement, lieu) et d’y renoncer si nécessaire.</li>
          <li>Tu restes vigilant face à tout comportement inapproprié, frauduleux ou malveillant.</li>
        </ul>
        <p>
          Conseils de prudence:
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>Privilégie des rendez‑vous dans des lieux publics et informe un proche de tes plans.</li>
          <li>Vérifie la compatibilité des attentes (niveau, durée, matériel) avant la rencontre.</li>
          <li>Pour un cours avec un pro, vérifie son identité, ses qualifications, son assurance et les conditions proposées.</li>
          <li>Garde les échanges importants dans la messagerie Blob afin de pouvoir les retrouver si besoin.</li>
          <li>Apporte le matériel de sécurité adéquat et respecte les règles locales applicables.</li>
          <li>Interromps l’activité si tu ne te sens pas en sécurité ou à l’aise.</li>
        </ul>
        <p>
          Si tu rencontres un profil problématique, signale‑le promptement afin que nous puissions intervenir.
        </p>
        <div className="pt-4 border-t mt-6">
          <p className="text-sm text-muted-foreground">
            Pour plus de détails sur les conditions d&apos;utilisation, consulte les{' '}
            <a href="/terms" className="underline text-primary">
              Conditions Générales d&apos;Utilisation (CGU)
            </a>
            .
          </p>
        </div>
      </section>
    </div>
  );
}
