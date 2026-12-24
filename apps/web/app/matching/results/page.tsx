"use client";

// Force SSR for dynamic user-specific features
export const dynamic = 'force-dynamic';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BackBar } from '../../../components/BackBar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card';
import { apiClient } from '../../../lib/apiClient';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import type { DashboardUser } from '@/types/user';
import type { MatchingCandidate, MatchingSearchParams, MatchingSearchResponse, Sport, Level } from '@/types';
import { ListChecks } from 'lucide-react';
import { BlobAlert, BlobEmptyState, BlobPageHeader } from '@/components/blob';
import { clearMatchingStorage } from '../storage';

const levelLabels: Record<Level, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Confirmé',
  anytime: 'Peu importe'
};

const sportLabels: Record<Sport, string> = {
  surf: 'Surf',
  kitesurf: 'Kitesurf'
};

function ResultsInner() {
  const router = useRouter();
  const sp = useSearchParams();

  // Vérifier le rôle utilisateur
  useEffect(() => {
    (async () => {
      try {
        // No local hint check — truth comes from the server session.
        const user = await apiClient.me() as DashboardUser;
        if (user.role === 'PRO') {
          router.replace('/pro/dashboard');
          return;
        }
      } catch {
        router.replace('/login');
      }
    })();
  }, [router]);
  const sport = sp.get('sport') as Sport | null;
  const level = sp.get('level') as Level | null;
  const date = sp.get('date');
  const distanceKm = sp.get('distanceKm');
  const lat = sp.get('lat');
  const lng = sp.get('lng');
  const useGeoloc = sp.get('useGeoloc') === '1';
  type MatchingResults = MatchingSearchResponse & {
    criteria?: Partial<MatchingSearchParams>;
    total?: number;
    page?: number;
    pageSize?: number;
  };
  const [data, setData] = useState<MatchingResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const [sortBy, setSortBy] = useState<'distance' | 'name'>('distance');
  const resetCriteria = useCallback(() => {
    clearMatchingStorage();
    router.push('/matching');
  }, [router]);

  const loadResults = useCallback(async () => {
    if (!sport || !level || !date) return;
    const payload: MatchingSearchParams & { page: number; pageSize: number } = {
      sport,
      level,
      date,
      sortBy,
      excludeIds: [],
      limit: pageSize,
      page,
      pageSize,
    };
    if (useGeoloc && distanceKm) payload.distanceKm = Number(distanceKm);
    if (useGeoloc && lat && lng) payload.location = { lat: Number(lat), lng: Number(lng) };

    try {
      const response = await apiClient.searchMatching(payload) as MatchingResults;
      setData(response);
      setError(null);
    } catch {
      setError('Impossible de charger les profils. Réessaie dans un instant.');
    }
  }, [sport, level, date, sortBy, pageSize, page, useGeoloc, distanceKm, lat, lng]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      <BackBar fallbackHref="/matching/date" />

      <BlobPageHeader title="Résultats détaillés" subtitle="Compare les profils de ta sélection en un coup d’œil." />

      <Card className="border-2">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-muted text-foreground">
              Synthèse
            </Badge>
            <CardTitle className="flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-muted-foreground" />
              Résultats
            </CardTitle>
          </div>
          <CardDescription>
            {sport ? sportLabels[sport] : '—'} · {level ? levelLabels[level] : '—'} · {useGeoloc ? `${distanceKm ?? '—'} km` : 'sans géolocalisation'} · {date === 'anytime' ? 'peu importe' : date || '—'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground font-medium">Trier par :</span>
            {(['distance', 'name'] as const).map((key) => (
              <button
                key={key}
                aria-pressed={sortBy === key}
                className={`min-h-11 rounded-sm border-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide transition ${
                  sortBy === key ? 'border-blob-black bg-blob-yellow text-blob-black' : 'border-input hover:bg-accent'
                }`}
                onClick={() => { setPage(1); setData(null); setSortBy(key); }}
              >
                {key === 'distance' ? 'Distance' : 'Nom'}
              </button>
            ))}
          </div>

          {error && <BlobAlert variant="error">{error}<Button variant="outline" onClick={() => void loadResults()}>Réessayer</Button></BlobAlert>}
          {!error && !data && <p role="status" className="text-sm text-muted-foreground">Recherche en cours…</p>}

          {data && (
            <div className="space-y-4">

              {(data.results ?? []).length === 0 ? (
                <BlobEmptyState title="Aucun profil pour le moment" description="Essaie une autre date ou élargis ta zone de recherche." action={<Button variant="outline" onClick={resetCriteria}>Modifier ma sélection</Button>} />
              ) : (
                <div className="space-y-3">
                  {(data.results ?? []).map((r: MatchingCandidate) => (
                    <div key={r.id} className="rounded-sm border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <div className="break-words font-semibold flex flex-wrap items-center gap-2">
                          {r.displayName}
                          {r.wantsLesson && (
                            <span title="Souhaite un cours" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-700 px-2 py-0.5 text-[10px]">🎓 Cours</span>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {r.gender === 'FEMALE' ? 'Femme' : r.gender === 'MALE' ? 'Homme' : 'Autre'} • {r.sport ? sportLabels[r.sport as Sport] : r.sport} • {r.level ? levelLabels[r.level as Level] : r.level}
                        </div>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {r.distanceKm != null ? `${r.distanceKm} km` : 'Distance inconnue'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground pt-2">
                <div>
                  Page {data.page ?? page}/{Math.max(1, Math.ceil((data.total ?? 0) / (data.pageSize ?? pageSize)))} — {data.total ?? 0} résultats
                </div>
                {data.hasMore && (
                  <Button variant="outline" onClick={() => setPage((p) => p + 1)}>Charger plus</Button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button variant="outline" className="flex-1" onClick={resetCriteria}>
                  Modifier ma sélection
                </Button>
                <Button className="flex-1" onClick={() => router.push('/matching/cards')}>
                  Revenir aux profils
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="max-w-2xl mx-auto">Chargement…</div>}>
      <ResultsInner />
    </Suspense>
  );
}
