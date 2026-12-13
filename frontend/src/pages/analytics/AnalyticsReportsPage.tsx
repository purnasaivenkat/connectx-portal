import { useEffect, useState } from 'react';
import { Award, Building2, Download, GraduationCap, TrendingUp } from 'lucide-react';
import type { AnalyticsOverview } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { analyticsService } from '@/services/api';
import { exportToCsv } from '@/utils/formatters';
import { Button, Card, CardHeader, PageHeader, StatCard } from '@/components/ui';

export function AnalyticsReportsPage() {
  const { can } = useAuth();
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    analyticsService
      .getOverview()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'));
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-700">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading placement analytics...</div>;
  }

  const maxMonthlyOffers = Math.max(...data.monthlyTrends.map((m) => m.offersCount), 1);
  const maxCtcBucket = Math.max(...data.ctcDistribution.map((c) => c.count), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement Analytics & Reports"
        description="PostgreSQL-backed placement statistics, batch-wise conversion metrics, CTC bands, and exportable reports."
        actions={
          can('analytics:export') && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  exportToCsv('connectx-nirf-naac-compliance-report.csv', [
                    {
                      Metric: 'Total Registered Cohort',
                      Value: data.totalRegisteredStudents,
                    },
                    {
                      Metric: 'Eligible Students (Verified)',
                      Value: data.eligibleStudents,
                    },
                    {
                      Metric: 'Unique Students Placed',
                      Value: data.placedStudents,
                    },
                    {
                      Metric: 'Placement Percentage (%)',
                      Value: data.placementRatePercent,
                    },
                    {
                      Metric: 'Median Salary (NIRF GMS - LPA)',
                      Value: data.medianPackageLpa ?? 0,
                    },
                    {
                      Metric: 'Average Salary (LPA)',
                      Value: data.avgPackageLpa,
                    },
                    {
                      Metric: 'Highest Salary (LPA)',
                      Value: data.highestPackageLpa,
                    },
                    {
                      Metric: 'Total Offers Released',
                      Value: data.totalOffersReleased,
                    },
                    {
                      Metric: 'Active Partner Recruiters',
                      Value: data.partnerCompaniesCount,
                    },
                  ])
                }
              >
                <Download className="h-4 w-4" />
                Export NIRF / NAAC Summary (CSV)
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  exportToCsv(
                    'connectx-batch-placement-report.csv',
                    data.batchMetrics.map((b) => ({
                      Batch: b.batch,
                      EligibleStudents: b.eligibleStudents,
                      PlacedStudents: b.placedStudents,
                      PlacementRatePercent: b.placementRatePercent,
                      AverageCtcLPA: b.avgCtcLpa,
                      HighestCtcLPA: b.highestCtcLpa,
                    }))
                  )
                }
              >
                <Download className="h-4 w-4" />
                Export Batch Report (CSV)
              </Button>
            </div>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Offers Released"
          value={data.totalOffersReleased}
          hint={`${data.placedStudents} unique students placed`}
          icon={<Award className="h-5 w-5" />}
          accentClass="bg-uai-green-tint text-uai-green-dark"
        />
        <StatCard
          label="Overall Placement %"
          value={`${data.placementRatePercent}%`}
          hint={`${data.totalRegisteredStudents} registered total`}
          icon={<GraduationCap className="h-5 w-5" />}
          accentClass="bg-uai-royal-tint text-uai-royal"
        />
        <StatCard
          label="Average / Median CTC"
          value={`${data.avgPackageLpa} LPA`}
          hint={`Median (NIRF GMS): ${data.medianPackageLpa ?? 0} LPA • Highest: ${data.highestPackageLpa} LPA`}
          icon={<TrendingUp className="h-5 w-5" />}
          accentClass="bg-uai-navy/10 text-uai-navy"
        />
        <StatCard
          label="Partner Recruiters"
          value={data.partnerCompaniesCount}
          hint={`${data.activeDrivesCount} drives currently active`}
          icon={<Building2 className="h-5 w-5" />}
          accentClass="bg-uai-royal-tint text-uai-royal"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Monthly Offers Bar Chart */}
        <Card>
          <CardHeader title="Monthly Offers & Drive Velocity" subtitle="Placement drive offer trend" />
          <div className="p-6">
            {data.monthlyTrends.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-500">
                No monthly offer records available yet.
              </div>
            ) : (
              <>
                <div className="flex h-52 items-end justify-around gap-4 border-b border-uai-border pb-3">
                  {data.monthlyTrends.map((point) => {
                    const heightPct = Math.round((point.offersCount / maxMonthlyOffers) * 100);
                    return (
                      <div key={point.month} className="flex flex-1 flex-col items-center gap-2">
                        <span className="text-xs font-bold text-uai-navy">{point.offersCount}</span>
                        <div className="flex h-36 w-full max-w-12 items-end rounded-t-lg bg-slate-100">
                          <div
                            className="w-full rounded-t-lg bg-uai-royal transition-all"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex justify-around text-xs font-medium text-slate-600">
                  {data.monthlyTrends.map((point) => (
                    <div key={point.month} className="text-center">
                      <p>{point.month}</p>
                      <p className="text-[10px] text-slate-400">{point.drivesCount} drives</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </Card>

        {/* CTC Distribution */}
        <Card>
          <CardHeader title="Compensation (CTC) Distribution" subtitle="Offers segmented by package band" />
          <div className="space-y-4 p-6">
            {data.ctcDistribution.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-500">
                No compensation distribution records available yet.
              </div>
            ) : (
              data.ctcDistribution.map((bucket) => {
                const pct = Math.round((bucket.count / maxCtcBucket) * 100);
                return (
                  <div key={bucket.range}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-uai-navy">{bucket.range}</span>
                      <span className="font-medium text-slate-600">{bucket.count} offers</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-uai-green transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* Detailed Batch Table */}
      <Card className="overflow-hidden">
        <CardHeader title="Batch-wise Placement Breakdown" subtitle="Universal AI University year cohorts" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-uai-border bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-uai-navy">
              <tr>
                <th className="px-5 py-3.5">Year Batch</th>
                <th className="px-4 py-3.5">Eligible</th>
                <th className="px-4 py-3.5">Placed</th>
                <th className="px-4 py-3.5">Placement %</th>
                <th className="px-4 py-3.5">Avg CTC</th>
                <th className="px-5 py-3.5">Highest CTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.batchMetrics.map((bm) => (
                <tr key={bm.batch} className="hover:bg-uai-royal-tint/35">
                  <td className="px-5 py-3.5 font-bold text-uai-navy">{bm.batch}</td>
                  <td className="px-4 py-3.5 text-slate-700">{bm.eligibleStudents}</td>
                  <td className="px-4 py-3.5 font-semibold text-uai-royal">{bm.placedStudents}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-uai-royal"
                          style={{ width: `${bm.placementRatePercent}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-slate-700">{bm.placementRatePercent}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{bm.avgCtcLpa} LPA</td>
                  <td className="px-5 py-3.5 font-semibold text-uai-green-dark">{bm.highestCtcLpa} LPA</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Partner Recruiter Hiring Funnel */}
      {(data.companyFunnel?.length ?? 0) > 0 && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Recruiter Conversion Funnel"
            subtitle="Top partner organizations ordered by offers & candidate volume"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-uai-border bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-uai-navy">
                <tr>
                  <th className="px-5 py-3.5">Company</th>
                  <th className="px-4 py-3.5">Tier</th>
                  <th className="px-4 py-3.5">Drives / Slots</th>
                  <th className="px-4 py-3.5">Applicants</th>
                  <th className="px-5 py-3.5">Offers / Selected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.companyFunnel!.map((cf) => (
                  <tr key={cf.companyName} className="hover:bg-uai-royal-tint/35">
                    <td className="px-5 py-3.5 font-bold text-uai-navy">{cf.companyName}</td>
                    <td className="px-4 py-3.5 uppercase text-xs font-semibold text-slate-500">{cf.tier.replace('_', ' ')}</td>
                    <td className="px-4 py-3.5 text-slate-700">{cf.drivesCount}</td>
                    <td className="px-4 py-3.5 text-slate-700">{cf.applicantsCount}</td>
                    <td className="px-5 py-3.5 font-bold text-uai-green-dark">{cf.offersCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
