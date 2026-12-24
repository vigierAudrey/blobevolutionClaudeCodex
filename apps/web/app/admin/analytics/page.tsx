"use client";

// Force SSR for admin auth and dynamic data
export const dynamic = 'force-dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  apiClient,
  type AdminEngagementAnalytics,
  type AdminMatchingAnalytics,
  type AdminAnalyticsPeriod,
  type AdminBehaviorAnalytics,
  type AdminMatchingTTFM,
  type AdminLessonRequestsAnalytics,
  type AdminLessonPerformance,
  type AdminSportBreakdown,
  type AdminSupplyDiagnostics,
  type AdminAnalyticsOverview,
  type AdminConversationAnalytics,
  type AdminAnalyticsReasonBreakdown,
  type AdminAnalyticsGeoBreakdown,
  type AdminMarketplaceBottleneck,
  type AdminFunnelAnalytics,
} from '../../../lib/apiClient';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card';
import {
  ArrowLeft,
  BarChart3,
  Clock,
  ShieldCheck,
  Target,
  Users,
  AlertTriangle,
  Globe,
  LineChart,
  BookOpen,
  Activity,
  Info,
  MessageSquare,
  TrendingDown,
} from 'lucide-react';

const PERIODS: Array<{ value: AdminAnalyticsPeriod; label: string }> = [
  { value: '7d', label: '7 jours' },
  { value: '30d', label: '30 jours' },
  { value: '90d', label: '90 jours' },
  { value: '1y', label: '1 an' },
];

const formatNumber = (value: number | null | undefined) =>
  typeof value === 'number' ? value.toLocaleString('fr-FR') : 'Masqué';

const formatPercent = (value: number | null | undefined) =>
  typeof value === 'number' ? `${value.toFixed(1)}%` : 'Masqué';

const formatRatio = (value: number | null | undefined) =>
  typeof value === 'number' ? value.toFixed(2) : 'Masqué';

const formatMinutes = (value: number | null | undefined) => {
  if (typeof value !== 'number') return 'Masqué';
  if (value <= 0) return '0 min';
  if (value >= 180) {
    const hours = value / 60;
    return `${hours.toFixed(1)} h`;
  }
  return `${Math.round(value)} min`;
};

const formatHours = (value: number | null | undefined) => {
  if (typeof value !== 'number') return 'Masqué';
  if (value <= 0) return '0 h';
  if (value >= 48) {
    const days = value / 24;
    return `${days.toFixed(1)} j`;
  }
  return `${value.toFixed(1)} h`;
};

const TRIGGER_REASON_LABELS: Record<string, string> = {
  ACTIVATED: 'Activation',
  LOCATION_CHANGED: 'Déplacement',
  SPORT_CHANGED: 'Changement de sport',
  MANUAL: 'Manuel',
  UNKNOWN: 'Inconnu (legacy)',
};

// ─── Funnel Complet BlobConnect (Sprint C22) ─────────────────────────────────

const FUNNEL_STEPS: Array<{
  key: keyof AdminFunnelAnalytics['steps'];
  label: string;
  color: string;
  lossLabel: string;
}> = [
  {
    key: 'requestCreated',
    label: 'Demande créée',
    color: 'bg-muted text-foreground',
    lossLabel: '',
  },
  {
    key: 'proMatched',
    label: 'Pro trouvé',
    color: 'bg-muted text-foreground',
    lossLabel: 'sans pro dans le secteur → problème couverture géographique',
  },
  {
    key: 'contactSent',
    label: 'Contact envoyé',
    color: 'bg-muted text-foreground',
    lossLabel: 'pros trouvés mais aucun contact → problème déclenchement',
  },
  {
    key: 'connectionAccepted',
    label: 'Mise en relation acceptée',
    color: 'bg-emerald-50 text-emerald-900',
    lossLabel: 'contacts envoyés mais non acceptés → problème réactivité pro',
  },
  {
    key: 'conversationStarted',
    label: 'Conversation démarrée',
    color: 'bg-muted text-foreground',
    lossLabel: 'acceptées sans message → problème engagement post-match',
  },
];

function FunnelComplet({ data }: { data: AdminFunnelAnalytics }) {
  const { steps, globalRates, period } = data;

  const counts: Record<string, number> = {
    requestCreated: steps.requestCreated.count,
    proMatched: steps.proMatched.count,
    contactSent: steps.contactSent.count,
    connectionAccepted: steps.connectionAccepted.count,
    conversationStarted: steps.conversationStarted.count,
  };

  const rates: Record<string, number | null> = {
    requestCreated: null,
    proMatched: steps.proMatched.rateFromPrevious,
    contactSent: steps.contactSent.rateFromPrevious,
    connectionAccepted: steps.connectionAccepted.rateFromPrevious,
    conversationStarted: steps.conversationStarted.rateFromPrevious,
  };

  const isEmpty = steps.requestCreated.count === 0;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <TrendingDown className="h-5 w-5 text-foreground" />
        <h2 className="text-2xl font-semibold">Funnel Blob complet</h2>
        <Badge variant="outline" className="text-xs">
          {period.from} → {period.to}
        </Badge>
        <Badge variant="outline" className="text-xs">30 jours glissants</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Entonnoir visuel */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingDown className="h-4 w-4 text-foreground" />
              Entonnoir complet — 5 étapes
            </CardTitle>
            <CardDescription>
              Demande créée → Pro trouvé → Contact → Acceptée → Conversation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 font-mono text-sm">
            {FUNNEL_STEPS.map((step, idx) => {
              const count = counts[step.key];
              const rate = rates[step.key];
              const prevCount = idx > 0 ? counts[FUNNEL_STEPS[idx - 1].key] : null;
              const loss = prevCount !== null ? prevCount - count : 0;

              return (
                <div key={step.key}>
                  {idx > 0 && loss > 0 && (
                    <div className="flex items-start gap-2 px-4 text-xs text-red-600 py-1">
                      <TrendingDown className="h-3 w-3 shrink-0 mt-0.5" />
                      <span>
                        perte {formatNumber(loss)} — {step.lossLabel}
                      </span>
                    </div>
                  )}
                  <div className={`flex items-center justify-between rounded-sm px-4 py-3 ${step.color}`}>
                    <span className="font-semibold">{step.label}</span>
                    <span className="text-xl font-bold">
                      {formatNumber(count)}
                      {rate !== null && (
                        <span className="ml-2 text-sm font-normal opacity-70">
                          ({formatPercent(rate)})
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}

            {isEmpty && (
              <p className="text-center text-xs text-muted-foreground pt-2">
                Aucune donnée sur la période sélectionnée.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Taux globaux + interprétation */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Taux globaux</CardTitle>
              <CardDescription>Demande créée → Conversation démarrée</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">Demande → Conversation</p>
                <p className="text-3xl font-bold">
                  {globalRates.requestToConversationStarted !== null
                    ? formatPercent(globalRates.requestToConversationStarted)
                    : '—'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {formatNumber(steps.conversationStarted.count)} conversations /&nbsp;
                  {formatNumber(steps.requestCreated.count)} demandes
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Contact envoyé → Conversation</p>
                <p className="text-3xl font-bold">
                  {globalRates.contactSentToConversationStarted !== null
                    ? formatPercent(globalRates.contactSentToConversationStarted)
                    : '—'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {formatNumber(steps.conversationStarted.count)} conversations /&nbsp;
                  {formatNumber(steps.contactSent.count)} contacts envoyés
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-muted">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="h-4 w-4 text-foreground" />
                Interpréter les pertes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-foreground">
              <p>
                <span className="font-semibold">Peu de pros trouvés :</span> problème de couverture géographique ou manque de pros.
              </p>
              <p>
                <span className="font-semibold">Pros trouvés, peu de contacts :</span> problème de déclenchement ou filtres trop restrictifs.
              </p>
              <p>
                <span className="font-semibold">Contacts envoyés, peu d&apos;acceptations :</span> problème de réactivité pro ou intérêt faible.
              </p>
              <p>
                <span className="font-semibold">Mises en relation sans conversation :</span> problème d&apos;engagement post-match (UX, motivation).
              </p>
            </CardContent>
          </Card>

          <Card className="border-amber-100 bg-amber-50/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Lecture par cohorte
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-amber-900 space-y-1">
              <p>
                Ce funnel est calculé par <span className="font-semibold">cohorte de demandes et contacts créés dans la période</span>.
                Les acceptations et conversations sont rattachées à cette cohorte même si elles surviennent après la borne de fin.
              </p>
              <p className="text-amber-700">
                Exemple : une demande créée le 25 mai et acceptée le 2 juin sera comptée dans
                &laquo;Mise en relation acceptée&raquo; si la période inclut le 25 mai.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

// ─── Funnel Marketplace (Sprint C8) ──────────────────────────────────────────

const BOTTLENECK_LABELS: Record<AdminMarketplaceBottleneck, string> = {
  PRO_SUPPLY: 'Manque de pros',
  PRO_RESPONSE: 'Réponse des pros',
  HEALTHY: 'Marketplace saine',
};

const BOTTLENECK_COLORS: Record<AdminMarketplaceBottleneck, string> = {
  PRO_SUPPLY: 'text-red-700 bg-red-50 border-red-200',
  PRO_RESPONSE: 'text-amber-700 bg-amber-50 border-amber-200',
  HEALTHY: 'text-emerald-700 bg-emerald-50 border-emerald-200',
};

const SEVERITY_COLORS: Record<string, string> = {
  HIGH: 'bg-red-500',
  MEDIUM: 'bg-amber-500',
  LOW: 'bg-emerald-500',
};

interface FunnelMarketplaceProps {
  funnel: NonNullable<AdminAnalyticsOverview['marketplaceFunnel']>;
  health: NonNullable<AdminAnalyticsOverview['marketplaceHealth']>;
}

function FunnelMarketplace({ funnel, health }: FunnelMarketplaceProps) {
  const bottleneckClass = BOTTLENECK_COLORS[health.primaryBottleneck];
  const severityDotClass = SEVERITY_COLORS[health.severity] ?? 'bg-muted-foreground';

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <TrendingDown className="h-5 w-5 text-foreground" />
        <h2 className="text-2xl font-semibold">Funnel Marketplace</h2>
        <Badge variant="outline" className="text-xs">7 jours glissants</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Funnel visuel */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingDown className="h-4 w-4 text-foreground" />
              Entonnoir de sollicitation
            </CardTitle>
            <CardDescription>
              Demandes créées → couvertes par des pros → sollicitées
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 font-mono text-sm">
            {/* Étape 1 : demandes */}
            <div className="flex items-center justify-between rounded-sm bg-muted px-4 py-3">
              <span className="font-semibold text-foreground">Demandes créées</span>
              <span className="text-xl font-bold text-foreground">{formatNumber(funnel.requests7d)}</span>
            </div>

            {/* Perte couverture */}
            {funnel.requests7d > 0 && (
              <div className="flex items-center gap-2 px-4 text-xs text-red-600">
                <TrendingDown className="h-3 w-3 shrink-0" />
                <span>perte {formatNumber(funnel.coverageLoss)} (sans pro dans le secteur)</span>
              </div>
            )}

            {/* Étape 2 : couvertes */}
            <div className="flex items-center justify-between rounded-sm bg-muted px-4 py-3">
              <span className="font-semibold text-foreground">Demandes couvertes</span>
              <span className="text-xl font-bold text-foreground">
                {formatNumber(funnel.covered7d)}
                {funnel.coverageRatePct !== null && (
                  <span className="ml-2 text-sm font-normal text-foreground">({formatPercent(funnel.coverageRatePct)})</span>
                )}
              </span>
            </div>

            {/* Perte contact */}
            {funnel.requests7d > 0 && (
              <div className="flex items-center gap-2 px-4 text-xs text-amber-600">
                <TrendingDown className="h-3 w-3 shrink-0" />
                <span>perte {formatNumber(funnel.contactLoss)} (pros trouvés mais pas de demande de contact)</span>
              </div>
            )}

            {/* Étape 3 : contactées */}
            <div className="flex items-center justify-between rounded-sm bg-emerald-50 px-4 py-3">
              <span className="font-semibold text-emerald-800">Demandes sollicitées</span>
              <span className="text-xl font-bold text-emerald-900">
                {formatNumber(funnel.contacted7d)}
                {funnel.contactRatePct !== null && (
                  <span className="ml-2 text-sm font-normal text-emerald-600">({formatPercent(funnel.contactRatePct)})</span>
                )}
              </span>
            </div>

            {funnel.requests7d === 0 && (
              <p className="text-center text-xs text-muted-foreground pt-2">Aucun fanout sur les 7 derniers jours.</p>
            )}
          </CardContent>
        </Card>

        {/* Goulot principal */}
        <Card className={`border ${bottleneckClass}`}>
          <CardHeader>
            <CardTitle className="text-base">Goulot principal</CardTitle>
            <CardDescription>Diagnostic automatique — règles déterministes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <span className={`inline-block h-3 w-3 rounded-full ${severityDotClass}`} />
              <span className="text-2xl font-bold">
                {BOTTLENECK_LABELS[health.primaryBottleneck]}
              </span>
            </div>
            <Badge variant="outline" className={bottleneckClass}>
              Sévérité : {health.severity}
            </Badge>

            <div className="rounded-sm border bg-white/60 p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Règles de diagnostic :</p>
              <p>
                <span className="font-medium text-red-700">Manque de pros</span> — couverture &lt; 50 %
                {' '}(HIGH si &lt; 30 %, MEDIUM si 30–49 %)
              </p>
              <p>
                <span className="font-medium text-amber-700">Réponse des pros</span> — couverture ≥ 50 % et contact &lt; 30 %
                {' '}(HIGH si &lt; 15 %, MEDIUM si 15–29 %)
              </p>
              <p>
                <span className="font-medium text-emerald-700">Marketplace saine</span> — couverture ≥ 50 % et contact ≥ 30 %
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

export default function AdminAnalytics() {
  const router = useRouter();
  const [engagementData, setEngagementData] = useState<AdminEngagementAnalytics | null>(null);
  const [matchingData, setMatchingData] = useState<AdminMatchingAnalytics | null>(null);
  const [behaviorData, setBehaviorData] = useState<AdminBehaviorAnalytics | null>(null);
  const [ttfmData, setTtfmData] = useState<AdminMatchingTTFM | null>(null);
  const [lessonData, setLessonData] = useState<AdminLessonRequestsAnalytics | null>(null);
  const [lessonPerformanceData, setLessonPerformanceData] = useState<AdminLessonPerformance | null>(null);
  const [supplyData, setSupplyData] = useState<AdminSupplyDiagnostics | null>(null);
  const [overviewData, setOverviewData] = useState<AdminAnalyticsOverview | null>(null);
  const [conversationData, setConversationData] = useState<AdminConversationAnalytics | null>(null);
  const [funnelData, setFunnelData] = useState<AdminFunnelAnalytics | null>(null);
  const [period, setPeriod] = useState<AdminAnalyticsPeriod>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        // No local hint check — truth comes from the server session.
        const currentUser = await apiClient.me();
        if (currentUser.role !== 'ADMIN') {
          router.replace('/dashboard');
          return;
        }
      } catch (err) {
        console.error('Auth check failed:', err);
        router.replace('/login');
      }
    };

    checkAuth();
  }, [router]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [engagement, matching, behavior, ttfm, lesson, lessonPerf, supply, overview, conversations, funnel] = await Promise.all([
        apiClient.getEngagementAnalytics(period),
        apiClient.getMatchingAnalytics(period),
        apiClient.getBehaviorAnalytics(period),
        apiClient.getMatchingTTFMAnalytics(period),
        apiClient.getLessonRequestsAnalytics(period),
        apiClient.getLessonPerformanceAnalytics(),
        apiClient.getSupplyDiagnosticsAnalytics(),
        apiClient.getAdminAnalyticsOverview(),
        apiClient.getConversationAnalytics(7),
        apiClient.getFunnelAnalytics(),
      ]);

      setEngagementData(engagement);
      setMatchingData(matching);
      setBehaviorData(behavior);
      setTtfmData(ttfm);
      setLessonData(lesson);
      setLessonPerformanceData(lessonPerf);
      setSupplyData(supply);
      setOverviewData(overview);
      setConversationData(conversations);
      setFunnelData(funnel);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : null;
      setError(message || 'Erreur de chargement des analytics');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const rgpdThreshold = engagementData?.privacyThreshold ?? matchingData?.privacyThreshold ?? 20;

  const stickiness = engagementData?.stickiness;
  const retention = engagementData?.retention;
  const tractionTotals = engagementData?.totals;

  const ttfvRiders = ttfmData?.riders;
  const ttfvPros = ttfmData?.pros;

  const marketplace = matchingData;
  const trustSafety = behaviorData?.trustSafety;
  const blobosphere = behaviorData?.blobosphere;

  const blobosphereItems = useMemo(() => blobosphere?.items ?? [], [blobosphere?.items]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto space-y-6">
        <p>Chargement des analytics...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/admin/dashboard">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Retour
            </Button>
          </Link>
          <div>
            <h1 className="break-words text-2xl font-black uppercase tracking-wide sm:text-3xl">Preuves de valeur</h1>
            <p className="text-muted-foreground">Analytics RGPD-safe pour sponsors & partenaires</p>
          </div>
        </div>
        <div className="flex gap-2">
          {PERIODS.map((p) => (
            <Button
              key={p.value}
              variant={period === p.value ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      {error && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-red-600">{error}</p>
          </CardContent>
        </Card>
      )}

      <Card className="border-amber-200 bg-amber-50/70">
        <CardHeader className="flex flex-row items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <CardTitle className="text-sm">RGPD</CardTitle>
          <Badge variant="outline" className="text-amber-700">Seuil n &gt;= {rgpdThreshold}</Badge>
        </CardHeader>
        <CardContent className="text-sm text-amber-800">
          Segments masqués si l&apos;échantillon est inférieur à {rgpdThreshold}.
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-foreground" />
          <h2 className="text-2xl font-semibold">Traction Riders & Pros</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Utilisateurs actifs (MAU)</CardTitle>
              <CardDescription>Unique actifs sur la période</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="text-2xl font-semibold">
                {formatNumber(stickiness?.mau.total ?? null)}
              </div>
              <div className="text-xs text-muted-foreground">
                Riders: {formatNumber(stickiness?.mau.riders ?? null)} · Pros: {formatNumber(stickiness?.mau.pros ?? null)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Stickiness DAU/MAU</CardTitle>
              <CardDescription>Ratio moyen sur la période</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="text-2xl font-semibold">
                {formatPercent(stickiness?.stickiness.total ?? null)}
              </div>
              <div className="text-xs text-muted-foreground">
                Riders: {formatPercent(stickiness?.stickiness.riders ?? null)} · Pros: {formatPercent(stickiness?.stickiness.pros ?? null)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Nouveaux comptes</CardTitle>
              <CardDescription>Créés sur la période</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="text-2xl font-semibold">
                {formatNumber(tractionTotals?.newRiders ?? null)} riders
              </div>
              <div className="text-xs text-muted-foreground">{formatNumber(tractionTotals?.newPros ?? null)} pros</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LineChart className="h-4 w-4" />
              Rétention par cohorte (J+1/J+7/J+30)
            </CardTitle>
            <CardDescription>Basée sur les journées actives définies</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-sm font-semibold">Riders</p>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">J+1</p>
                    <p className="font-medium">{formatPercent(retention?.riders.day1.rate ?? null)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">J+7</p>
                    <p className="font-medium">{formatPercent(retention?.riders.day7.rate ?? null)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">J+30</p>
                    <p className="font-medium">{formatPercent(retention?.riders.day30.rate ?? null)}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Cohorte: {formatNumber(retention?.riders.cohortSize ?? null)}</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold">Pros</p>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">J+1</p>
                    <p className="font-medium">{formatPercent(retention?.pros.day1.rate ?? null)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">J+7</p>
                    <p className="font-medium">{formatPercent(retention?.pros.day7.rate ?? null)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">J+30</p>
                    <p className="font-medium">{formatPercent(retention?.pros.day30.rate ?? null)}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Cohorte: {formatNumber(retention?.pros.cohortSize ?? null)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4" />
              Time-to-first-value (TTFV)
            </CardTitle>
            <CardDescription>Délai médian avant action valeur</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm font-semibold">Riders</p>
                <p className="text-2xl font-semibold">{formatMinutes(ttfvRiders?.medianMinutes ?? null)}</p>
                <p className="text-xs text-muted-foreground">P90: {formatMinutes(ttfvRiders?.p90Minutes ?? null)}</p>
              </div>
              <div>
                <p className="text-sm font-semibold">Pros</p>
                <p className="text-2xl font-semibold">{formatMinutes(ttfvPros?.medianMinutes ?? null)}</p>
                <p className="text-xs text-muted-foreground">P90: {formatMinutes(ttfvPros?.p90Minutes ?? null)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-emerald-600" />
          <h2 className="text-2xl font-semibold">Marketplace Health</h2>
          <Badge variant="outline" className="border-amber-400 bg-amber-50 text-amber-700 text-xs font-normal">
            Données historiques — fonctionnalité retirée
          </Badge>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Demandes vs offres</CardTitle>
              <CardDescription>Ratio global · données figées</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">
                {formatRatio(
                  marketplace?.acceptance.totalRequests && marketplace.acceptance.totalRequests > 0
                    ? (marketplace.acceptance.totalRequests || 0) / (marketplace.acceptance.responseSampleSize || 1)
                    : null,
                )}
              </div>
              <p className="text-xs text-muted-foreground">Ratio indicatif (demandes / réponses)</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Ancien taux de réponse</CardTitle>
              <CardDescription>Données figées · module historique retiré</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatPercent(marketplace?.acceptance.acceptanceRate ?? null)}</div>
              <p className="text-xs text-muted-foreground">Total: {formatNumber(marketplace?.acceptance.totalRequests ?? null)} demandes</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Délai de réponse médian</CardTitle>
              <CardDescription>Données figées · module historique retiré</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatHours(marketplace?.acceptance.medianResponseHours ?? null)}</div>
              <p className="text-xs text-muted-foreground">Sur {formatNumber(marketplace?.acceptance.responseSampleSize ?? null)} réponses</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4" />
              Supply vs Demand par sport & zone large
            </CardTitle>
            <CardDescription>Données figées — module historique retiré · segments masqués si n &lt; {rgpdThreshold}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2">Sport</th>
                  <th>Zone</th>
                  <th>Demandes</th>
                  <th>Offres</th>
                  <th>Ratio</th>
                </tr>
              </thead>
              <tbody>
                {marketplace?.supplyDemand.map((segment) => (
                  <tr key={`${segment.sport}-${segment.zoneLarge}`} className="border-t">
                    <td className="py-2 font-medium">{segment.sport}</td>
                    <td>{segment.zoneLarge}</td>
                    <td>{formatNumber(segment.demandRequests)}</td>
                    <td>{formatNumber(segment.supplyAvailabilities)}</td>
                    <td>{formatRatio(segment.ratio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ancienne réponse par sport</CardTitle>
            <CardDescription>Données figées — module historique retiré · masqué si n &lt; {rgpdThreshold}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2">Sport</th>
                  <th>Demandes</th>
                  <th>Taux de réponse</th>
                  <th>Délai médian</th>
                </tr>
              </thead>
              <tbody>
                {marketplace?.acceptanceBySport.map((row) => (
                  <tr key={row.sport} className="border-t">
                    <td className="py-2 font-medium">{row.sport}</td>
                    <td>{formatNumber(row.totalRequests)}</td>
                    <td>{formatPercent(row.acceptanceRate)}</td>
                    <td>{formatHours(row.medianResponseHours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-rose-600" />
          <h2 className="text-2xl font-semibold">Trust & Safety</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Pros vérifiés</CardTitle>
              <CardDescription>Part du réseau vérifié</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">
                {formatPercent(trustSafety?.verifiedProsRate ?? null)}
              </div>
              <p className="text-xs text-muted-foreground">
                {formatNumber(trustSafety?.verifiedProsCount ?? null)} / {formatNumber(trustSafety?.totalPros ?? null)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Signalements / 1k users</CardTitle>
              <CardDescription>Période sélectionnée</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatNumber(trustSafety?.reportsPer1kUsers ?? null)}</div>
              <p className="text-xs text-muted-foreground">Total: {formatNumber(trustSafety?.reportsTotal ?? null)} signalements</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Délai médian modération</CardTitle>
              <CardDescription>Signalement → action</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatHours(trustSafety?.moderationMedianHours ?? null)}</div>
              <p className="text-xs text-muted-foreground">{formatNumber(trustSafety?.moderationSampleSize ?? null)} actions</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-foreground" />
          <h2 className="text-2xl font-semibold">Blobosphère (SEO / Content)</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Pageviews</CardTitle>
              <CardDescription>Articles publiés</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatNumber(blobosphere?.totals.pageviews ?? null)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Outbound clicks</CardTitle>
              <CardDescription>Promos / partenaires</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatNumber(blobosphere?.totals.outboundClicks ?? null)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Conversions inscription</CardTitle>
              <CardDescription>Consentement requis</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{formatNumber(blobosphere?.totals.signupConversions ?? null)}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Performance par article</CardTitle>
            <CardDescription>Masqué si n &lt; {rgpdThreshold}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2">Article</th>
                  <th>Lecture</th>
                  <th>Pageviews</th>
                  <th>Outbound</th>
                  <th>Signups</th>
                </tr>
              </thead>
              <tbody>
                {blobosphereItems.map((item) => (
                  <tr key={item.slug} className="border-t">
                    <td className="py-2">
                      <p className="font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.slug}</p>
                    </td>
                    <td>{item.readingTimeMinutes} min</td>
                    <td>{formatNumber(item.pageviews)}</td>
                    <td>{formatNumber(item.outboundClicks)}</td>
                    <td>{formatNumber(item.signupConversions)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monétisation pub</CardTitle>
            <CardDescription>AdSense non configuré</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Not configured · Inventaire interne: {formatNumber(blobosphere?.totals.pageviews ?? null)} pageviews / {formatNumber(blobosphere?.totals.outboundClicks ?? null)} outbound clicks.
          </CardContent>
        </Card>
      </section>

      {/* ── Funnel Complet BlobConnect (Sprint C22) ── */}
      {funnelData && <FunnelComplet data={funnelData} />}

      {/* ── Funnel Marketplace (Sprint C8) ── */}
      {overviewData && (
        <FunnelMarketplace
          funnel={overviewData.marketplaceFunnel}
          health={overviewData.marketplaceHealth}
        />
      )}

      {conversationData && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-emerald-600" />
            <h2 className="text-2xl font-semibold">Conversations après mise en relation</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Mises en relation</CardTitle>
                <CardDescription>ContactRequests acceptées · {conversationData.windowDays} jours</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{formatNumber(conversationData.connectedContactsCount)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Conversations démarrées</CardTitle>
                <CardDescription>Au moins un message réel après acceptation</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{formatNumber(conversationData.conversationsStartedCount)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Taux mise en relation → conversation</CardTitle>
                <CardDescription>Conversations démarrées / mises en relation</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{formatPercent(conversationData.conversationStartRate)}</p>
              </CardContent>
            </Card>
          </div>
          {conversationData.bySport.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Démarrage par sport</CardTitle>
                <CardDescription>Sport issu des fanouts de demandes de cours quand disponible</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Sport</th>
                        <th className="py-2 pr-4 text-right">Mises en relation</th>
                        <th className="py-2 pr-4 text-right">Démarrées</th>
                        <th className="py-2 pr-4 text-right">Taux</th>
                      </tr>
                    </thead>
                    <tbody>
                      {conversationData.bySport.map((row) => (
                        <tr key={row.sport} className="border-t">
                          <td className="py-2 pr-4">{row.sport}</td>
                          <td className="py-2 pr-4 text-right">{formatNumber(row.connectedContactsCount)}</td>
                          <td className="py-2 pr-4 text-right">{formatNumber(row.conversationsStartedCount)}</td>
                          <td className="py-2 pr-4 text-right">{formatPercent(row.conversationStartRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </section>
      )}

      {/* ── Demandes de cours (BloboMap) ── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-foreground" />
          <h2 className="text-2xl font-semibold">Demandes de cours</h2>
        </div>

        {/* KPI cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Demandes actives</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonData?.snapshot.totalActive ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                dont {formatNumber(lessonData?.snapshot.newInPeriod ?? null)} dans la période
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                Inactives &gt; 30 j
                <span
                  title="RiderProfile avec wantsLesson=true dont updatedAt < now - 30 jours. Ces demandes sont comptées dans le total actif mais probablement obsolètes. Attention : updatedAt se réinitialise à toute modification du profil (pas seulement wantsLesson). Si > 30 % du total, les volumes de demandes peuvent être surestimés."
                  className="cursor-help"
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const inactive = lessonData?.snapshot.inactiveRequests30d ?? 0;
                const total = lessonData?.snapshot.totalActive ?? 0;
                const pct = total > 0 ? Math.round((inactive / total) * 100) : 0;
                const isHigh = pct > 30;
                return (
                  <>
                    <p className={`text-3xl font-bold ${isHigh ? 'text-orange-600' : ''}`}>
                      {formatNumber(inactive)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {pct}% des actives
                      {isHigh && ' — données potentiellement biaisées'}
                    </p>
                  </>
                );
              })()}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Surf / Kitesurf</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                {formatNumber(lessonData?.snapshot.bySport.surf ?? null)}
                <span className="text-base font-normal text-muted-foreground"> surf</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatNumber(lessonData?.snapshot.bySport.kitesurf ?? null)} kitesurf
                {(lessonData?.snapshot.bySport.other ?? 0) > 0 && ` · ${lessonData?.snapshot.bySport.other} autre`}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Contacts pros (période)</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonData?.proContactStats.totalContacts ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {lessonData?.proContactStats.masked
                  ? 'Riders sollicités : masqué'
                  : `${formatNumber(lessonData?.proContactStats.distinctRidersContacted ?? null)} riders sollicités`}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Taux de sollicitation pro</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                {lessonData?.proContactStats.masked
                  ? 'Masqué'
                  : formatPercent(lessonData?.proContactStats.contactRatePct ?? null)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Délai médian : {formatHours(lessonData?.proContactStats.medianFirstContactHours ?? null)}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Sollicitation pro des demandes de cours (Sprint C2) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="h-4 w-4 text-emerald-600" />
              Sollicitation pro des demandes · 7 jours glissants
            </CardTitle>
            <CardDescription>Part des demandes de cours ayant généré au moins une demande de contact pro</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Demandes 7 j</p>
                <p className="text-3xl font-bold">{formatNumber(overviewData?.requests7d ?? null)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Demandes pro 7 j</p>
                <p className="text-3xl font-bold">{formatNumber(overviewData?.contacted7d ?? null)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Taux de sollicitation pro</p>
                <p className="text-3xl font-bold">
                  {overviewData === null
                    ? 'Chargement…'
                    : overviewData.contactRatePct === null
                    ? '—'
                    : formatPercent(overviewData.contactRatePct)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Couverture géographique des demandes (Sprint C3) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-foreground" />
              Couverts par des pros · 7 jours glissants
            </CardTitle>
            <CardDescription>Demandes pour lesquelles au moins un pro a été trouvé dans le secteur</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Demandes 7 j</p>
                <p className="text-3xl font-bold">{formatNumber(overviewData?.requests7d ?? null)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Couvertes 7 j</p>
                <p className="text-3xl font-bold">{formatNumber(overviewData?.covered7d ?? null)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Taux de couverture</p>
                <p className="text-3xl font-bold">
                  {overviewData === null
                    ? 'Chargement…'
                    : overviewData.coverageRatePct === null
                    ? '—'
                    : formatPercent(overviewData.coverageRatePct)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Par sport — breakdown C5 */}
        {overviewData && overviewData.bySport.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-foreground" />
                Par sport · 7 jours glissants
              </CardTitle>
              <CardDescription>Demandes, contacts et couverture par discipline</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b">
                      <th className="pb-2 pr-4">Sport</th>
                      <th className="pb-2 pr-4 text-right">Demandes</th>
                      <th className="pb-2 pr-4 text-right">Demandes pro</th>
                      <th className="pb-2 pr-4 text-right">Sollicitation</th>
                      <th className="pb-2 pr-4 text-right">Couvertes</th>
                      <th className="pb-2 text-right">Couverture</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewData.bySport.map((row) => (
                      <tr key={row.sport} className="border-t">
                        <td className="py-2 pr-4 font-medium capitalize">{row.sport}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.requests7d)}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.contacted7d)}</td>
                        <td className="py-2 pr-4 text-right">
                          {row.contactRatePct === null ? '—' : formatPercent(row.contactRatePct)}
                        </td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.covered7d)}</td>
                        <td className="py-2 text-right">
                          {row.coverageRatePct === null ? '—' : formatPercent(row.coverageRatePct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Répartition par déclencheur — breakdown C6 */}
        {overviewData && overviewData.reasonBreakdown.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-orange-600" />
                Répartition par déclencheur · 7 jours glissants
              </CardTitle>
              <CardDescription>Origine des fanouts de cours (raison de déclenchement)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b">
                      <th className="pb-2 pr-4">Raison</th>
                      <th className="pb-2 pr-4 text-right">Fanouts</th>
                      <th className="pb-2 pr-4 text-right">Demandes</th>
                      <th className="pb-2 pr-4 text-right">Demandes pro</th>
                      <th className="pb-2 pr-4 text-right">Sollicitation</th>
                      <th className="pb-2 pr-4 text-right">Couvertes</th>
                      <th className="pb-2 text-right">Couverture</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewData.reasonBreakdown.map((row: AdminAnalyticsReasonBreakdown) => (
                      <tr key={row.reason} className="border-t">
                        <td className="py-2 pr-4 font-medium">{TRIGGER_REASON_LABELS[row.reason] ?? row.reason}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.fanouts7d)}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.requests7d)}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.contacted7d)}</td>
                        <td className="py-2 pr-4 text-right">
                          {row.contactRatePct === null ? '—' : formatPercent(row.contactRatePct)}
                        </td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.covered7d)}</td>
                        <td className="py-2 text-right">
                          {row.coverageRatePct === null ? '—' : formatPercent(row.coverageRatePct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Diagnostic géographique — breakdown C7 */}
        {overviewData && overviewData.geoBreakdown.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="h-4 w-4 text-emerald-600" />
                Diagnostic géographique · 7 jours glissants
              </CardTitle>
              <CardDescription>
                Zones de demande de cours · masqué si n &lt; {rgpdThreshold} · grille 1° ≈ 111 km · trié par volume décroissant
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b">
                      <th className="pb-2 pr-4">Zone</th>
                      <th className="pb-2 pr-4 text-right">Demandes</th>
                      <th className="pb-2 pr-4 text-right">Couvertes</th>
                      <th className="pb-2 pr-4 text-right">Couverture</th>
                      <th className="pb-2 pr-4 text-right">Demandes pro</th>
                      <th className="pb-2 text-right">Sollicitation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewData.geoBreakdown.map((row: AdminAnalyticsGeoBreakdown) => (
                      <tr key={row.zone} className="border-t">
                        <td className="py-2 pr-4 font-mono text-xs">{row.zone}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.requests7d)}</td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.covered7d)}</td>
                        <td className="py-2 pr-4 text-right">
                          {row.coverageRatePct === null ? '—' : formatPercent(row.coverageRatePct)}
                        </td>
                        <td className="py-2 pr-4 text-right">{formatNumber(row.contacted7d)}</td>
                        <td className="py-2 text-right">
                          {row.contactRatePct === null ? '—' : formatPercent(row.contactRatePct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Répartition par nombre d'élèves */}
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4" />
                Taille de groupe
              </CardTitle>
              <CardDescription>Nombre d&apos;élèves par demande</CardDescription>
            </CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-2">Taille</th>
                    <th>Nb demandes</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: 'Solo (1)', value: lessonData?.snapshot.byStudentCount.solo ?? 0 },
                    { label: 'Duo (2)', value: lessonData?.snapshot.byStudentCount.duo ?? 0 },
                    { label: 'Groupe (3+)', value: lessonData?.snapshot.byStudentCount.group ?? 0 },
                  ].map((row) => {
                    const total = lessonData?.snapshot.totalActive ?? 0;
                    const pct = total > 0 ? (row.value / total) * 100 : 0;
                    return (
                      <tr key={row.label} className="border-t">
                        <td className="py-2 font-medium">{row.label}</td>
                        <td>{formatNumber(row.value)}</td>
                        <td>{formatPercent(pct)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Zones géographiques */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="h-4 w-4" />
                Zones géographiques
              </CardTitle>
              <CardDescription>Segments masqués si n &lt; {lessonData?.privacyThreshold ?? 20}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {(lessonData?.byZone.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune donnée géographique disponible.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="py-2">Zone</th>
                      <th>Nb demandes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(lessonData?.byZone ?? []).slice(0, 10).map((z) => (
                      <tr key={z.zone} className="border-t">
                        <td className="py-2 font-mono text-xs">{z.zone}</td>
                        <td>
                          {z.masked ? (
                            <span className="text-muted-foreground italic">masqué (n={z.sampleSize})</span>
                          ) : (
                            formatNumber(z.count)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ── Performance des demandes de cours (fanouts opérationnels) ── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-foreground" />
          <h2 className="text-2xl font-semibold">Performance des demandes de cours</h2>
          <Badge variant="outline" className="text-xs">7 jours glissants + aujourd&apos;hui</Badge>
        </div>

        {/* Ligne 1 : volume */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Demandes aujourd&apos;hui</CardTitle>
              <CardDescription>Rider-jours actifs (DISTINCT requestId) · aujourd&apos;hui</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonPerformanceData?.requestsToday ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatNumber(lessonPerformanceData?.requests7d ?? null)} rider-jours sur 7 j
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                Riders distincts 7 j
                <span
                  title="COUNT DISTINCT riderRef sur 7 jours glissants. riderRef = sha256(riderId)[:24] — pseudonyme stable par rider. Contrairement à requests7d (rider-jours), ce chiffre compte chaque rider une seule fois même s'il a eu des demandes actives plusieurs jours."
                  className="cursor-help"
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </span>
              </CardTitle>
              <CardDescription>COUNT DISTINCT riderRef · indépendant des jours actifs</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonPerformanceData?.uniqueRiders7d ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                riders uniques (pas rider-jours)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pros notifiés aujourd&apos;hui</CardTitle>
              <CardDescription>Notifications créées ce jour</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonPerformanceData?.prosNotifiedToday ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatNumber(lessonPerformanceData?.prosNotified7d ?? null)} sur 7 jours
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                Taux de correspondance
                <span
                  title="% des fan-outs ayant trouvé au moins 1 pro éligible dans le périmètre géographique du rider. Formule : COUNT(*) FILTER (prosFound > 0) / COUNT(*) * 100. Un taux bas (< 60 %) peut signaler une zone sans pros ou un rayon trop restreint. Retourne N/A si aucun fan-out sur la période."
                  className="cursor-help"
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </span>
              </CardTitle>
              <CardDescription>Fanouts avec ≥ 1 pro trouvé · 7 jours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                {lessonPerformanceData?.matchRate !== null && lessonPerformanceData?.matchRate !== undefined
                  ? formatPercent(lessonPerformanceData.matchRate)
                  : 'N/A'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {lessonPerformanceData?.noMatchRequests ?? 0} sans pro trouvé
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Ligne 2 : qualité fanout */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Moy. pros éligibles</CardTitle>
              <CardDescription>prosFound / fanout · 7 jours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatRatio(lessonPerformanceData?.avgProsFound ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">pros dans le périmètre</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Moy. pros notifiés</CardTitle>
              <CardDescription>prosNotified / fanout · 7 jours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatRatio(lessonPerformanceData?.avgProsPerRequest ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">notifications envoyées</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Erreurs notifications</CardTitle>
              <CardDescription>Créations échouées · 7 jours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(lessonPerformanceData?.notificationFailures ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">échecs INSERT base</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Taux succès notif.</CardTitle>
              <CardDescription>Succès / (succès + échecs) · 7 jours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                {lessonPerformanceData?.notificationSuccessRate != null
                  ? formatPercent(lessonPerformanceData.notificationSuccessRate)
                  : 'N/A'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {lessonPerformanceData?.notificationSuccessRate == null ? 'Aucun fanout' : ''}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Ligne 3 : répartition par sport */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4" />
              Répartition par sport · 7 jours
            </CardTitle>
            <CardDescription>matchRate et pros trouvés par discipline · fanouts avec sport renseigné uniquement</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4">Sport</th>
                  <th className="pr-4">Demandes (rider-jours)</th>
                  <th className="pr-4">Match rate</th>
                  <th>Moy. pros trouvés</th>
                </tr>
              </thead>
              <tbody>
                {((['surf', 'kitesurf', 'other'] as const)).map((sport) => {
                  const row: AdminSportBreakdown | undefined = lessonPerformanceData?.bySport[sport];
                  return (
                    <tr key={sport} className="border-t">
                      <td className="py-2 pr-4 font-medium capitalize">{sport}</td>
                      <td className="pr-4">{formatNumber(row?.requests7d ?? null)}</td>
                      <td className="pr-4">
                        {row?.matchRate !== null && row?.matchRate !== undefined
                          ? formatPercent(row.matchRate)
                          : 'N/A'}
                      </td>
                      <td>{formatRatio(row?.avgProsFound ?? null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>

      {/* ── Disponibilité des pros ── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-emerald-600" />
          <h2 className="text-2xl font-semibold">Disponibilité des pros</h2>
          <Badge variant="outline" className="text-xs">Snapshot actuel</Badge>
        </div>

        {/* Métriques globales */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pros vérifiés</CardTitle>
              <CardDescription>Total actifs (non supprimés)</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(supplyData?.verifiedProsTotal ?? null)}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                Localisation renseignée
                <span
                  title="Pros vérifiés avec lat/lng dans ProProfile. Sans coordonnées, le pro n'apparaît dans aucun fanout géographique — même avec les notifications activées."
                  className="cursor-help"
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </span>
              </CardTitle>
              <CardDescription>Condition requise pour le fanout spatial</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(supplyData?.verifiedProsWithLocation ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatNumber(supplyData?.verifiedProsMissingLocation ?? null)} sans localisation
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                Notifications cours activées
                <span
                  title="Pros avec notifyLessonRequests=true ou sans préférences enregistrées (défaut true). Opt-out = pros ayant explicitement positionné notifyLessonRequests=false."
                  className="cursor-help"
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </span>
              </CardTitle>
              <CardDescription>Éligibles aux demandes de cours</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatNumber(supplyData?.verifiedProsNotifyLessonEnabled ?? null)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {formatNumber(supplyData?.verifiedProsLessonOptOut ?? null)} opt-out
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Breakdown par sport */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4" />
              Répartition par sport
            </CardTitle>
            <CardDescription>Éligibilité des pros vérifiés aux fanouts par discipline</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4">Sport</th>
                  <th className="pr-4" title="Total des pros vérifiés — dénominateur commun">Pros vérifiés</th>
                  <th className="pr-4" title="Pros vérifiés avec lat/lng renseignés — condition sine qua non pour le fanout spatial">Avec localisation</th>
                  <th title="Pros avec notifyLessonRequests=true ET notifyFor[Sport]=true (ou sans préférences = défaut true)">Notifs activées</th>
                </tr>
              </thead>
              <tbody>
                {(['surf', 'kitesurf'] as const).map((sport) => {
                  const row = supplyData?.bySport[sport];
                  return (
                    <tr key={sport} className="border-t">
                      <td className="py-2 pr-4 font-medium capitalize">{sport}</td>
                      <td className="pr-4">{formatNumber(row?.prosVerified ?? null)}</td>
                      <td className="pr-4">{formatNumber(row?.prosWithLocation ?? null)}</td>
                      <td>{formatNumber(row?.prosNotifyEnabled ?? null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
