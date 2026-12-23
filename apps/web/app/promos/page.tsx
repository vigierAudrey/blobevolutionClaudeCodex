import type { Metadata } from 'next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { BackBar } from '../../components/BackBar';
import { Badge } from '../../components/ui/badge';
import { Sparkles, Tag } from 'lucide-react';

// Placeholder non MVP : ne pas indexer tant que la fonctionnalité n'existe pas.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PromosPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10">
      <BackBar fallbackHref="/dashboard" />

      {/* Page Header */}
      <div className="flex flex-col items-start gap-3 pb-2 border-b">
        <div className="p-2 rounded-sm bg-muted dark:bg-card">
          <Tag className="w-5 h-5 text-foreground dark:text-foreground" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words text-2xl font-black uppercase tracking-wide sm:text-3xl">Offres promotionnelles</h1>
            <Badge variant="secondary" className="bg-muted text-foreground dark:bg-card dark:text-foreground">
              <Sparkles className="w-3 h-3 mr-1" />
              Partenariats
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">Deals exclusifs avec écoles, loueurs et acteurs de la glisse</p>
        </div>
      </div>

      <Card className="border-2">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="bg-card text-foreground">
              Aperçu
            </Badge>
            <CardTitle>Espace partenariats</CardTitle>
          </div>
          <CardDescription>Espace dédié aux promotions et aux collabs avec des pros.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="p-4 bg-muted border border-border rounded-sm">
            <div className="flex items-start gap-3">
              <span className="text-2xl">🚀</span>
              <div className="flex-1">
                <h3 className="font-semibold text-foreground mb-2">Bientôt disponible</h3>
                <p className="text-sm text-foreground mb-3">
                  Cette section accueillera des offres promotionnelles exclusives pour la communauté Blob.
                </p>
                <p className="text-sm text-foreground">
                  Au fur et à mesure du développement de la plateforme, nous proposerons des partenariats
                  avec des écoles de surf, des loueurs d&apos;équipement et d&apos;autres acteurs de la glisse.
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 bg-muted border border-border rounded-sm">
            <div className="flex items-start gap-3">
              <span className="text-2xl">🤝</span>
              <div className="flex-1">
                <h3 className="font-semibold text-foreground mb-2">Vous êtes partenaire ?</h3>
                <p className="text-sm text-foreground mb-3">
                  Si vous êtes une école de surf, un loueur d&apos;équipement, ou un acteur de la glisse
                  intéressé par un partenariat, cet espace pourra accueillir vos offres promotionnelles.
                </p>
                <p className="text-xs text-muted-foreground italic">
                  Les détails du programme de partenariat seront communiqués prochainement.
                </p>
              </div>
            </div>
          </div>

          <div className="text-center pt-2">
            <p className="text-xs text-muted-foreground">
              Cette page sera mise à jour au fur et à mesure de l&apos;évolution du projet
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
