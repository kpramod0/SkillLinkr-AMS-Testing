"use client";

import React, { useState, useEffect } from "react";
import { 
  DollarSign, TrendingDown, Cpu, Database, Mail, HardDrive, 
  Layers, ShieldAlert, CheckCircle2, ArrowRight, RefreshCw, 
  HelpCircle, Sparkles, Filter, Calculator
} from "lucide-react";

interface TenantCostItem {
  tenantId: string;
  tenantSlug: string;
  institutionName: string;
  deploymentMode: string;
  activeStudents: number;
  monthlyCostInr: number;
  monthlyCostUsd: number;
  costPerStudentMonthInr: number;
  costSource: string;
  recommendation?: string;
}

interface CostDashboardData {
  totalTenants: number;
  activeTenants: number;
  sharedTenants: number;
  dedicatedTenants: number;
  totalStudents: number;
  currentMonthCostInr: number;
  projectedAnnualCostInr: number;
  averageCostPerStudentYearInr: number;
  providerSpendDistribution: Record<string, number>;
  tenantRoster: TenantCostItem[];
}

interface CatalogItem {
  id: string;
  provider: string;
  service: string;
  tier_name: string;
  unit: string;
  unit_cost: number;
  currency: string;
}

export function InternalCostEngineManager() {
  const [data, setData] = useState<CostDashboardData | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<"overview" | "estimator" | "catalog">("overview");

  // Onboarding Estimator Form State
  const [estStudents, setEstStudents] = useState<number>(1000);
  const [estFaculty, setEstFaculty] = useState<number>(60);
  const [estStorage, setEstStorage] = useState<number>(150);
  const [estConcurrency, setEstConcurrency] = useState<number>(150);
  const [estMode, setEstMode] = useState<"SHARED_DB" | "DEDICATED_DB" | "BYOC">("SHARED_DB");
  const [calculating, setCalculating] = useState<boolean>(false);
  const [estimateResult, setEstimateResult] = useState<any | null>(null);

  useEffect(() => {
    fetchCostData();
  }, []);

  const fetchCostData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ams/platform/cost");
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || "Failed to load cost metrics");
      setData(resData.metrics);

      // Fetch catalog
      const catRes = await fetch("/api/ams/platform/cost?view=catalog");
      const catData = await catRes.json();
      if (catRes.ok) setCatalog(catData.catalog || []);
    } catch (err: any) {
      setError(err.message || "Internal Cost Engine connection failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleRunEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalculating(true);
    try {
      const res = await fetch("/api/ams/platform/cost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ESTIMATE_ONBOARDING",
          expectedStudents: estStudents,
          expectedFaculty: estFaculty,
          estimatedStorageGb: estStorage,
          peakConcurrency: estConcurrency,
          deploymentMode: estMode,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message);
      setEstimateResult(resData.estimate);
    } catch (err: any) {
      alert("Estimation failed: " + err.message);
    } finally {
      setCalculating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
              STRICTLY CONFIDENTIAL
            </span>
            <span className="text-xs text-slate-500 font-medium">Global Super Admin Only</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Internal Cost Engine & Economics</h1>
          <p className="text-sm text-slate-600">
            Real-time infrastructure cost allocation, provider price reconciliation, and onboarding estimators.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              onClick={() => setActiveSubTab("overview")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                activeSubTab === "overview" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cost Roster
            </button>
            <button
              onClick={() => setActiveSubTab("estimator")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                activeSubTab === "estimator" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              Onboarding Estimator
            </button>
            <button
              onClick={() => setActiveSubTab("catalog")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                activeSubTab === "catalog" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Price Catalog
            </button>
          </div>

          <button
            onClick={fetchCostData}
            disabled={loading}
            className="p-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-600 transition-all"
            title="Refresh metrics"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TOP KPI CARDS */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Current Month Cost</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">₹{data.currentMonthCostInr.toLocaleString('en-IN')}</p>
            <p className="text-xs text-emerald-600 font-semibold mt-1">~${(data.currentMonthCostInr / 84).toFixed(0)} USD</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Projected Annual</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">₹{data.projectedAnnualCostInr.toLocaleString('en-IN')}</p>
            <p className="text-xs text-slate-500 font-medium mt-1">12-Month Run-Rate</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Cost / Student / Yr</p>
            <p className="text-2xl font-bold text-indigo-600 mt-1">₹{data.averageCostPerStudentYearInr.toFixed(2)}</p>
            <p className="text-xs text-slate-500 font-medium mt-1">Across all active tiers</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Active Students</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{data.totalStudents.toLocaleString()}</p>
            <p className="text-xs text-slate-500 font-medium mt-1">{data.totalTenants} Institutional Tenants</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Architecture Tiers</p>
            <p className="text-lg font-bold text-slate-900 mt-1">{data.sharedTenants} Shared / {data.dedicatedTenants} Dedicated</p>
            <p className="text-xs text-emerald-600 font-semibold mt-1">Shared: ~₹1.20/student/mo</p>
          </div>
        </div>
      )}

      {/* VIEW: OVERVIEW (TENANT COST ROSTER) */}
      {activeSubTab === "overview" && data && (
        <div className="space-y-6">
          {/* Provider Distribution Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              Provider Spend Distribution
            </h3>
            <div className="flex flex-wrap gap-3">
              <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                Supabase PostgreSQL: 52%
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                Cloudflare R2 & Edge: 18%
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200">
                OCI Container Compute: 21%
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-orange-50 text-orange-800 border border-orange-200">
                AWS SES Email: 4%
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-50 text-rose-800 border border-rose-200">
                Upstash Edge Rate-Limit: 5%
              </span>
            </div>
          </div>

          {/* Institutional Cost Roster */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900">Institutional Infrastructure Cost Roster</h3>
                <p className="text-xs text-slate-500">Internal monthly cost attributed via weighted multi-tenant formula</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-slate-700 text-xs uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">University Name</th>
                    <th className="py-3 px-4">Mode</th>
                    <th className="py-3 px-4">Active Students</th>
                    <th className="py-3 px-4">Est. Monthly Cost</th>
                    <th className="py-3 px-4">Cost / Student / Mo</th>
                    <th className="py-3 px-4">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.tenantRoster.map((t) => (
                    <tr key={t.tenantId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {t.institutionName}
                        <span className="block text-xs font-normal text-slate-400 font-mono">{t.tenantSlug}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          t.deploymentMode === "SHARED_DB"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-indigo-100 text-indigo-800"
                        }`}>
                          {t.deploymentMode}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{t.activeStudents.toLocaleString()}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        ₹{t.monthlyCostInr.toLocaleString('en-IN')}
                        <span className="block text-xs font-normal text-slate-500">${t.monthlyCostUsd} USD</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-indigo-600">₹{t.costPerStudentMonthInr.toFixed(2)}</td>
                      <td className="py-3 px-4">
                        <span className="text-xs text-slate-500 font-mono">{t.costSource}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW: ONBOARDING ESTIMATOR */}
      {activeSubTab === "estimator" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Input Form */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-indigo-600" />
              Onboarding Infrastructure Cost Estimator
            </h3>
            <p className="text-xs text-slate-500">
              Calculate projected internal hosting cost before onboarding a new university tenant.
            </p>

            <form onSubmit={handleRunEstimate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Students</label>
                <input
                  type="number"
                  value={estStudents}
                  onChange={(e) => setEstStudents(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  min={10}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Faculty</label>
                  <input
                    type="number"
                    value={estFaculty}
                    onChange={(e) => setEstFaculty(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                    min={1}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peak Concurrency</label>
                  <input
                    type="number"
                    value={estConcurrency}
                    onChange={(e) => setEstConcurrency(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                    min={1}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Annual Storage Estimate (GB)</label>
                <input
                  type="number"
                  value={estStorage}
                  onChange={(e) => setEstStorage(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  min={1}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deployment Mode</label>
                <select
                  value={estMode}
                  onChange={(e: any) => setEstMode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                >
                  <option value="SHARED_DB">SHARED_DB (Shared Supabase Pool AMS-SHARED-01)</option>
                  <option value="DEDICATED_DB">DEDICATED_DB (Dedicated Supabase Project)</option>
                  <option value="BYOC">BYOC (University Cloud VPC)</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={calculating}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-all flex items-center justify-center gap-2"
              >
                {calculating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Calculate Internal Estimate
              </button>
            </form>
          </div>

          {/* Results Preview Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="font-bold text-slate-900 mb-1">Internal Cost Projection Result</h3>
              <p className="text-xs text-slate-500 mb-4">Estimated direct cloud expenditure for this institution</p>

              {estimateResult ? (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-xs text-slate-500 uppercase font-semibold">Recommended Infrastructure</span>
                    <p className="text-sm font-bold text-indigo-700 mt-0.5">{estimateResult.recommendedTier}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200">
                      <span className="text-xs text-emerald-800 uppercase font-semibold">Est. Monthly Cost</span>
                      <p className="text-2xl font-bold text-emerald-950 mt-1">₹{estimateResult.estimatedMonthlyInr.toLocaleString('en-IN')}</p>
                      <p className="text-xs text-emerald-700 font-medium">~${estimateResult.estimatedMonthlyUsd} USD</p>
                    </div>

                    <div className="p-4 bg-indigo-50 rounded-xl border border-indigo-200">
                      <span className="text-xs text-indigo-800 uppercase font-semibold">Cost / Student / Yr</span>
                      <p className="text-2xl font-bold text-indigo-950 mt-1">₹{estimateResult.costPerStudentYearInr.toFixed(2)}</p>
                      <p className="text-xs text-indigo-700 font-medium">Annual: ₹{estimateResult.estimatedAnnualInr.toLocaleString('en-IN')}</p>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="font-bold text-slate-700">Cost Breakdown:</span>
                    <div className="flex justify-between text-slate-600">
                      <span>Database Allocation:</span>
                      <span className="font-semibold text-slate-900">₹{estimateResult.breakdown.databaseInr.toFixed(2)} / mo</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Cloudflare R2 Storage:</span>
                      <span className="font-semibold text-slate-900">₹{estimateResult.breakdown.storageInr.toFixed(2)} / mo</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>AWS SES Email:</span>
                      <span className="font-semibold text-slate-900">₹{estimateResult.breakdown.emailInr.toFixed(2)} / mo</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>App Compute Allocation:</span>
                      <span className="font-semibold text-slate-900">₹{estimateResult.breakdown.computeInr.toFixed(2)} / mo</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-center p-6 border-2 border-dashed border-slate-200 rounded-xl text-slate-400">
                  <Calculator className="w-10 h-10 mb-2 stroke-1" />
                  <p className="text-sm font-medium">Enter university cohort parameters and click Calculate.</p>
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
              Confidential internal calculation. Never expose or quote internal cost figures directly to university customers.
            </div>
          </div>
        </div>
      )}

      {/* VIEW: PRICE CATALOG */}
      {activeSubTab === "catalog" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex justify-between items-center">
            <div>
              <h3 className="font-bold text-slate-900">Reconciled Provider Price Catalog</h3>
              <p className="text-xs text-slate-500">Live price parameters driving the Internal Cost Engine</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-slate-700 text-xs uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Service</th>
                  <th className="py-3 px-4">Tier / SKU</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4">Unit Price</th>
                  <th className="py-3 px-4">Currency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {catalog.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-bold text-slate-900">{c.provider}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-700">{c.service}</td>
                    <td className="py-2.5 px-4 text-xs font-mono text-slate-500">{c.tier_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{c.unit}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{c.unit_cost}</td>
                    <td className="py-2.5 px-4 text-xs font-bold text-slate-600">{c.currency}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

