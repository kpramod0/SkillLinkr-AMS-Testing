'use client';

import React, { useState, useEffect } from 'react';
import { CustomDomainRecord, VerificationInstructions } from '@/lib/custom-domains/types';

interface CustomDomainManagerProps {
  tenantId: string;
  isControlPlane?: boolean;
}

export function CustomDomainManager({ tenantId, isControlPlane = false }: CustomDomainManagerProps) {
  const [hostnames, setHostnames] = useState<CustomDomainRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form state
  const [newHostname, setNewHostname] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [selectedInstructions, setSelectedInstructions] = useState<VerificationInstructions | null>(null);
  const [activeHostAction, setActiveHostAction] = useState<string | null>(null);

  const apiBase = isControlPlane
    ? `/api/ams/platform/tenants/${tenantId}/custom-domains`
    : `/api/ams/tenant/custom-domains`;

  const fetchHostnames = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(apiBase);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch hostnames');
      setHostnames(data.hostnames || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tenantId) {
      fetchHostnames();
    }
  }, [tenantId]);

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHostname.trim()) return;

    try {
      setSubmitting(true);
      setError(null);
      setSuccess(null);
      const res = await fetch(apiBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostname: newHostname.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add custom domain');
      setSuccess(`Custom domain ${newHostname} added. Please configure DNS TXT record to verify.`);
      setNewHostname('');
      await fetchHostnames();
      // Auto-load instructions for newly added domain
      await handleViewInstructions(data.customDomain.hostname);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewInstructions = async (hostname: string) => {
    try {
      setError(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/instructions`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch instructions');
      setSelectedInstructions(data.instructions);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleVerify = async (hostname: string) => {
    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/verify`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification check failed');
      if (data.verified) {
        setSuccess(`Domain ${hostname} successfully verified! You can now activate it.`);
      } else {
        setError(`Verification challenge not found yet for ${hostname}. Please verify DNS TXT propagation.`);
      }
      await fetchHostnames();
      await handleViewInstructions(hostname);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const handleRotateToken = async (hostname: string) => {
    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/rotate-token`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to rotate token');
      setSuccess(`Verification token regenerated for ${hostname}. Please update your DNS TXT record.`);
      await fetchHostnames();
      await handleViewInstructions(hostname);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const handleActivate = async (hostname: string) => {
    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/activate`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Activation failed');
      setSuccess(`Custom domain ${hostname} is now ACTIVE and routable!`);
      await fetchHostnames();
      if (selectedInstructions?.hostname === hostname) {
        await handleViewInstructions(hostname);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const handleDisable = async (hostname: string) => {
    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/disable`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Disable failed');
      setSuccess(`Custom domain ${hostname} is now DISABLED.`);
      await fetchHostnames();
      if (selectedInstructions?.hostname === hostname) {
        await handleViewInstructions(hostname);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const handleMakePrimary = async (hostname: string) => {
    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}/make-primary`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to set as primary');
      setSuccess(`Custom domain ${hostname} is now the PRIMARY hostname for this tenant!`);
      await fetchHostnames();
      if (selectedInstructions?.hostname === hostname) {
        await handleViewInstructions(hostname);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const handleRemove = async (hostname: string) => {
    if (!confirm(`Are you sure you want to remove ${hostname}? This cannot be undone.`)) return;

    try {
      setActiveHostAction(hostname);
      setError(null);
      setSuccess(null);
      const res = await fetch(`${apiBase}/${encodeURIComponent(hostname)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove domain');
      setSuccess(`Custom domain ${hostname} removed.`);
      if (selectedInstructions?.hostname === hostname) {
        setSelectedInstructions(null);
      }
      await fetchHostnames();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActiveHostAction(null);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setSuccess('Copied to clipboard!');
    setTimeout(() => setSuccess(null), 3000);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Custom University Domains</h3>
          <p className="text-sm text-slate-500">
            Configure institutional domains (e.g. <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">skilllinkr.kiit.ac.in</code>) as aliases for this workspace.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2">
          <span>⚠️</span>
          <div>
            <strong className="font-semibold">Error: </strong>
            <span>{error}</span>
          </div>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2">
          <span>✓</span>
          <div>{success}</div>
        </div>
      )}

      {/* Add Custom Domain Form */}
      <form onSubmit={handleAddDomain} className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={newHostname}
          onChange={(e) => setNewHostname(e.target.value)}
          placeholder="e.g. academic.university.edu"
          className="flex-1 px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          disabled={submitting}
        />
        <button
          type="submit"
          disabled={submitting || !newHostname.trim()}
          className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {submitting ? 'Adding...' : 'Add Custom Domain'}
        </button>
      </form>

      {/* Hostnames Table */}
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading hostnames...</div>
        ) : hostnames.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No hostnames registered.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Hostname</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Ownership</th>
                  <th className="px-4 py-3">Routing Status</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {hostnames.map((h) => {
                  const isActing = activeHostAction === h.hostname;
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">
                        {h.hostname}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          h.type === 'DEFAULT' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'
                        }`}>
                          {h.type}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          h.verification_status === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : h.verification_status === 'FAILED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {h.verification_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          h.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : h.status === 'DISABLED'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {h.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {h.is_primary ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-indigo-100 text-indigo-800">
                            PRIMARY
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Alias</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {h.type === 'CUSTOM' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleViewInstructions(h.hostname)}
                              className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                            >
                              DNS Config
                            </button>

                            {h.verification_status !== 'VERIFIED' && (
                              <button
                                type="button"
                                disabled={isActing}
                                onClick={() => handleVerify(h.hostname)}
                                className="text-xs text-emerald-600 hover:text-emerald-800 font-medium disabled:opacity-50"
                              >
                                {isActing ? 'Verifying...' : 'Verify'}
                              </button>
                            )}

                            {h.verification_status === 'VERIFIED' && h.status !== 'ACTIVE' && (
                              <button
                                type="button"
                                disabled={isActing}
                                onClick={() => handleActivate(h.hostname)}
                                className="text-xs text-emerald-600 hover:text-emerald-800 font-medium disabled:opacity-50"
                              >
                                Activate
                              </button>
                            )}

                            {h.status === 'ACTIVE' && !h.is_primary && (
                              <button
                                type="button"
                                disabled={isActing}
                                onClick={() => handleMakePrimary(h.hostname)}
                                className="text-xs text-indigo-600 hover:text-indigo-800 font-medium disabled:opacity-50"
                              >
                                Make Primary
                              </button>
                            )}

                            {h.status === 'ACTIVE' && (
                              <button
                                type="button"
                                disabled={isActing}
                                onClick={() => handleDisable(h.hostname)}
                                className="text-xs text-amber-600 hover:text-amber-800 font-medium disabled:opacity-50"
                              >
                                Disable
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isActing}
                              onClick={() => handleRemove(h.hostname)}
                              className="text-xs text-rose-600 hover:text-rose-800 font-medium disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </>
                        )}
                        {h.type === 'DEFAULT' && (
                          <span className="text-xs text-slate-400 italic">Protected</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* DNS Verification Instructions Drawer/Panel */}
      {selectedInstructions && (
        <div className="mt-6 border border-indigo-200 bg-indigo-50/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <span>📋</span> DNS Configuration for <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-indigo-700">{selectedInstructions.hostname}</code>
            </h4>
            <button
              type="button"
              onClick={() => setSelectedInstructions(null)}
              className="text-slate-400 hover:text-slate-600 text-xs"
            >
              Close
            </button>
          </div>

          <p className="text-xs text-slate-600">
            To prove institutional ownership, add this DNS TXT record in your university's DNS management portal:
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <div className="text-slate-500 font-medium mb-1">Record Type</div>
              <div className="font-mono font-semibold text-slate-900">TXT</div>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <div className="text-slate-500 font-medium mb-1">Record Name / Host</div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-900 break-all">{selectedInstructions.recordName}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedInstructions.recordName)}
                  className="text-indigo-600 hover:text-indigo-800 font-medium text-xs whitespace-nowrap"
                >
                  Copy
                </button>
              </div>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200 md:col-span-2">
              <div className="text-slate-500 font-medium mb-1">Record Value / Challenge Token</div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-900 break-all">{selectedInstructions.recordValue}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedInstructions.recordValue)}
                  className="text-indigo-600 hover:text-indigo-800 font-medium text-xs whitespace-nowrap"
                >
                  Copy
                </button>
              </div>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200 md:col-span-2">
              <div className="text-slate-500 font-medium mb-1">Target Ingress (CNAME Routing)</div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-900">{selectedInstructions.cnameTarget}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedInstructions.cnameTarget)}
                  className="text-indigo-600 hover:text-indigo-800 font-medium text-xs whitespace-nowrap"
                >
                  Copy
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleVerify(selectedInstructions.hostname)}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg text-xs"
            >
              Verify Ownership Now
            </button>
            <button
              type="button"
              onClick={() => handleRotateToken(selectedInstructions.hostname)}
              className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-medium rounded-lg text-xs"
            >
              Regenerate Challenge Token
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
