"use client";
import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Users, AlertCircle, CheckCircle2, Lock, Download, RefreshCw, ShieldCheck, Search, Filter, Copy, Check, ChevronDown, ChevronUp, X, KeyRound } from "lucide-react";

const CopyPasswordButton = ({ text, className = "" }: { text: string; className?: string }) => {
    const [copied, setCopied] = useState(false);
    return (
        <button 
            type="button"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text);
                } else {
                    const textarea = document.createElement("textarea");
                    textarea.value = text;
                    document.body.appendChild(textarea);
                    textarea.select();
                    try { document.execCommand("copy"); } catch (err) {}
                    document.body.removeChild(textarea);
                }
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }}
            className={`transition-colors px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 border font-semibold shrink-0 cursor-pointer ${
                copied 
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm" 
                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300"
            } ${className}`}
            title="Copy Password"
        >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span className="text-xs font-bold">{copied ? "Copied!" : "Copy"}</span>
        </button>
    );
};

export function AcademicUsersManager({ institutionId }: { institutionId?: string | null } = {}) {
    const [users, setUsers] = useState<any[]>([]);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [filterOrigin, setFilterOrigin] = useState("all");
    const [filterStatus, setFilterStatus] = useState("all");
    const [mode, setMode] = useState<'list' | 'add' | 'bulk'>('list');
    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
    const [provisionResults, setProvisionResults] = useState<any[] | null>(null);
    const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
    const [credentialsDownloaded, setCredentialsDownloaded] = useState(false);
    const [recentPasswords, setRecentPasswords] = useState<Record<string, string>>({});
    const [regeneratingEmail, setRegeneratingEmail] = useState<string | null>(null);

    const [addName, setAddName] = useState('');
    const [addEmail, setAddEmail] = useState('');
    const [addRole, setAddRole] = useState('student');
    
    const [bulkFile, setBulkFile] = useState<File | null>(null);
    const [bulkRole, setBulkRole] = useState('student');

    const fetchUsers = async () => {
        try {
            setFetchError(null);
            const queryUrl = `/api/internal/academic/users/directory?limit=1000&_t=${Date.now()}${institutionId ? `&institution_id=${encodeURIComponent(institutionId)}` : ''}`;
            const res = await fetch(queryUrl, { 
                cache: 'no-store',
                headers: { 'Cache-Control': 'no-cache, no-store' }
            });
            if (res.ok) {
                const data = await res.json();
                setUsers(data.users || []);
            } else {
                setFetchError("Unable to load Academic Users.");
                setMessage({ type: 'error', text: "Unable to load Academic Users. Server returned an error." });
            }
        } catch (e) {
            console.error(e);
            setFetchError("Unable to load Academic Users.");
            setMessage({ type: 'error', text: "Unable to load Academic Users. Network error." });
        }
    };

    useEffect(() => {
        fetchUsers();
    }, [institutionId, mode]);

    const [loadingUserId, setLoadingUserId] = useState<string | null>(null);

    const toggleUserStatus = async (facultyId: string, currentStatus: string) => {
        if (!facultyId) {
            alert('Missing canonical Faculty ID. Please refresh the page.');
            return;
        }
        setLoadingUserId(facultyId);
        try {
            const action = currentStatus === 'active' ? 'disable_access' : 'enable_access';
            const res = await fetch('/api/ams/internal/faculty/manage', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ faculty_id: facultyId, action, reason: 'Admin toggle access from directory' })
            });
            
            if (res.ok) {
                const data = await res.json();
                if (data.success) {
                    setMessage({ type: 'success', text: 'Access status updated successfully.' });
                    await fetchUsers(); // Re-fetch to update directory data
                } else {
                    setMessage({ type: 'error', text: data.error || 'Failed to update access status.' });
                }
            } else {
                let errText = 'Failed to update status';
                try {
                    const errData = await res.json();
                    errText = errData.error || errText;
                } catch {
                    errText = await res.text();
                }
                alert('Error: ' + errText); setMessage({ type: 'error', text: errText });
                console.error('Toggle status error:', errText);
            }
        } catch (e: any) {
            alert('Network error while attempting to update status.');
            console.error('Toggle status fetch error:', e);
        } finally {
            setLoadingUserId(null);
        }
    };

    const handleRegeneratePassword = async (email: string) => {
        try {
            setRegeneratingEmail(email);
            const res = await fetch('/api/internal/academic/users/regenerate-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });
            if (res.ok) {
                const data = await res.json();
                
                // 1. Same as while adding account/mail: set Provisioning Results card with password and Copy button
                setProvisionResults([{
                    email,
                    status: 'PASSWORD REGENERATED',
                    password: data.password
                }]);
                setCredentialsDownloaded(false);
                setMessage({ type: 'success', text: `Temporary password regenerated successfully for ${email}` });

                // 2. Also keep password inline on that specific user row for immediate copy
                setRecentPasswords(prev => ({ ...prev, [email]: data.password }));

                try {
                    if (navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(data.password);
                    }
                } catch (e) {}

                // Scroll to top so Provisioning Results card is clearly visible
                if (typeof window !== "undefined" && window.innerWidth >= 768) { window.scrollTo({ top: 0, behavior: "smooth" }); }
            } else {
                let errText = 'Failed to regenerate password';
                try {
                    const errData = await res.json();
                    errText = errData.error || errText;
                } catch {
                    errText = await res.text();
                }
                setMessage({ type: 'error', text: errText });
                alert(errText);
            }
        } catch(e: any) {
            alert('Failed: ' + (e.message || 'Network error'));
        } finally {
            setRegeneratingEmail(null);
        }
    };

    const handleAddUser = async (e: any) => {
        e.preventDefault();
        try {
            const res = await fetch('/api/internal/academic/users/add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    users: [{
                        email: addEmail.trim(),
                        role: addRole
                    }]
                })
            });
            if (res.ok) {
                const data = await res.json();
                if (data.results && data.results.length === 1 && data.results[0].status === 'FAILED') {
                     setMessage({ type: 'error', text: data.results[0].error === 'Domain not allowed for this institution' ? 'EMAIL_DOMAIN_NOT_ALLOWED' : data.results[0].error });
                     return;
                }
                const allExisting = data.results && data.results.length > 0 && data.results.every((r: any) => r.status === 'ALREADY_EXISTS' || r.status === 'EXISTING');
                if (allExisting) {
                    setMessage({ type: 'success', text: 'Account already exists on SkillLinkr. Existing credentials and onboarding status preserved.' });
                } else {
                    setMessage({ type: 'success', text: 'User added successfully' });
                }
                setProvisionResults(data.results.map((r: any) => ({ ...r, role: addRole })));
                setCredentialsDownloaded(false);
                setMode('list');
                fetchUsers();
            } else {
                const err = await res.json();
                setMessage({ type: 'error', text: err.error === 'EMAIL_DOMAIN_NOT_ALLOWED' ? "This email does not belong to your institution's approved domain." : (err.error || 'Failed to add user') });
            }
        } catch (err) {
            setMessage({ type: 'error', text: 'Error' });
        }
    };

    const handleBulkUpload = async (e: any) => {
        e.preventDefault();
        if (!bulkFile) return;
        try {
            const text = await bulkFile.text();
            const lines = text.split('\n').map(l => l.trim()).filter(l => l);
            
            let parsedUsers = [];
            let startIndex = 0;
            if (lines[0].toLowerCase().includes('email')) startIndex = 1;
            
            for (let i = startIndex; i < lines.length; i++) {
                const parts = lines[i].split(',').map(p => p.trim());
                if (!parts[0]) continue;
                
                const userEmail = parts[0];
                const userRole = parts[1] || bulkRole;
                const firstName = parts[2] || '';
                const lastName = parts[3] || '';
                const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
                
                parsedUsers.push({
                    email: userEmail,
                    role: userRole,
                    first_name: firstName,
                    last_name: lastName,
                    full_name: fullName
                });
            }

            if (parsedUsers.length === 0) {
                setMessage({ type: 'error', text: 'No valid rows found in CSV' });
                return;
            }

            const res = await fetch('/api/internal/academic/users/add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ users: parsedUsers })
            });
            
            if (res.ok) {
                const data = await res.json();
                const allExisting = data.results && data.results.length > 0 && data.results.every((r: any) => r.status === 'ALREADY_EXISTS' || r.status === 'EXISTING');
                if (allExisting) {
                    setMessage({ type: 'success', text: 'All accounts already exist on SkillLinkr. Existing credentials and onboarding status preserved.' });
                } else {
                    setMessage({ type: 'success', text: `Processed ${data.results?.length || 0} users successfully.` });
                }
                setProvisionResults(data.results.map((r: any) => ({ ...r, role: r.role || bulkRole })));
                setCredentialsDownloaded(false);
                setMode('list');
                fetchUsers();
            } else {
                const err = await res.json();
                setMessage({ type: 'error', text: err.error === 'EMAIL_DOMAIN_NOT_ALLOWED' ? "This email does not belong to your institution's approved domain." : (err.error || 'Bulk provisioning failed') });
            }
        } catch (err) {
            setMessage({ type: 'error', text: 'Error' });
        }
    };

    const downloadCredentials = () => {
        if (!provisionResults || credentialsDownloaded) return;
        const header = "Email,Role,Temporary Password,Status,Note\n";
        const rows = provisionResults.map((r: any) => {
            const isExisting = r.status === 'ALREADY_EXISTS' || r.status === 'EXISTING';
            const pass = r.password || (isExisting ? 'Existing Account (Password Retained)' : '');
            const note = isExisting ? 'Existing account and onboarding status preserved' : 'Newly provisioned account';
            return `"${r.email}","${r.role || 'student'}","${pass}","${r.status}","${note}"`;
        }).join('\n');
        const blob = new Blob([header + rows], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'credentials.csv';
        a.click();
        setCredentialsDownloaded(true);
    };

    const downloadTemplate = () => {
        const text = "email,role,first_name,last_name\nstudent1@kiit.ac.in,student,Rohan,Sharma\nfaculty1@kiit.ac.in,faculty,Dr. Ananya,Rath";
        const blob = new Blob([text], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'bulk_import_template.csv';
        a.click();
    };

    const filteredUsers = users.filter(u => {
        const isAmsOrigin = u.account_origin === 'ams' || u.account_origin === 'admin';
        if (filterOrigin !== 'all') {
            if (filterOrigin === 'ams' && !isAmsOrigin) return false;
            if (filterOrigin === 'self' && isAmsOrigin) return false;
        }
        if (filterStatus !== 'all') {
            if (filterStatus === 'active' && u.status !== 'active') return false;
            if (filterStatus === 'suspended' && u.status === 'suspended') return false;
        }
        if (searchQuery) {
            const q = searchQuery.toLowerCase().trim();
            const matchesEmail = (u.verified_email || '').toLowerCase().includes(q);
            const matchesName = (u.full_name || '').toLowerCase().includes(q) || (u.first_name || '').toLowerCase().includes(q) || (u.last_name || '').toLowerCase().includes(q);
            if (!matchesEmail && !matchesName) return false;
        }
        return true;
    });


    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-gray-50 p-4 rounded-xl shadow-sm border border-gray-100">
                <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2"><Users className="w-6 h-6 text-indigo-600"/> Academic Users</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white p-1 rounded-lg border shadow-sm w-full lg:w-auto">
                    <button onClick={() => setMode('list')} className={`w-full min-w-0 px-2 py-2 rounded-md text-center text-sm font-semibold transition-all ${mode === 'list' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-100'}`}>Directory List</button>
                    <button onClick={() => setMode('add')} className={`w-full min-w-0 px-2 py-2 rounded-md text-center text-sm font-semibold transition-all ${mode === 'add' ? 'bg-blue-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-100'}`}>Add Individual</button>
                    <button onClick={() => setMode('bulk')} className={`w-full min-w-0 px-2 py-2 rounded-md text-center text-sm font-semibold transition-all ${mode === 'bulk' ? 'bg-emerald-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-100'}`}>Bulk Import</button>
                </div>
            </div>

            {message && (
                <div className={`p-4 rounded-lg flex items-center gap-3 ${message.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
                    {message.type === 'error' ? <AlertCircle className="w-5 h-5"/> : <CheckCircle2 className="w-5 h-5"/>}
                    <span className="font-medium">{message.text}</span>
                </div>
            )}

            {provisionResults && (
                <div className="p-5 bg-yellow-50 border border-yellow-300 rounded-xl shadow-sm">
                    <h3 className="text-lg font-bold text-yellow-900 mb-2 flex items-center gap-2"><Lock className="w-5 h-5"/> Provisioning Results (Save Now!)</h3>
                    <p className="text-sm text-yellow-800 mb-4 font-medium">Temporary passwords are generated ONLY for brand-new users. Pre-existing accounts retain their original credentials and onboarding status.</p>
                    <button onClick={downloadCredentials} disabled={credentialsDownloaded} className={`mb-5 px-4 py-2 transition-colors text-white text-sm font-semibold rounded-lg flex items-center gap-2 shadow-sm ${credentialsDownloaded ? 'bg-gray-400 cursor-not-allowed' : 'bg-yellow-600 hover:bg-yellow-700'}`}><Download className="w-4 h-4"/> {credentialsDownloaded ? 'Credentials Downloaded' : 'Download Credentials (.csv)'}</button>
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                        {provisionResults.map((r, i) => {
                            const isExisting = r.status === 'ALREADY_EXISTS' || r.status === 'EXISTING';
                            return (
                                <div key={i} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-white rounded border text-sm font-mono">
                                    <div className="flex flex-wrap items-center gap-2 sm:gap-4 truncate">
                                        <span className="font-semibold sm:w-64 truncate text-gray-800" title={r.email}>{r.email}</span>
                                        {isExisting ? (
                                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                                                ALREADY REGISTERED
                                            </span>
                                        ) : (
                                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                NEW PROVISION
                                            </span>
                                        )}
                                        <span className="text-xs text-gray-500 uppercase">{r.role || 'student'}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {isExisting ? (
                                            <span className="text-xs text-gray-500 font-sans italic">
                                                Existing credentials preserved (No temporary password generated)
                                            </span>
                                        ) : r.password ? (
                                            <div className="flex flex-wrap items-center gap-2 text-green-700 font-bold bg-green-50 px-3 py-1 rounded-md border border-green-200">
                                                <span>{r.password}</span>
                                                <CopyPasswordButton text={r.password} />
                                            </div>
                                        ) : null}
                                        {r.error && <span className="text-red-600 text-xs font-sans">{r.error}</span>}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {mode === 'add' && (
                <form onSubmit={handleAddUser} className="bg-white p-6 rounded-xl border shadow-sm space-y-4 max-w-lg">
                    <h3 className="font-bold text-lg border-b pb-2">Add Individual User</h3>
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1">Email *</label>
                        <input type="email" value={addEmail} onChange={e => setAddEmail(e.target.value)} required className="w-full p-2 border rounded-md" placeholder="e.g. faculty123@kiit.ac.in"/>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1">Role *</label>
                        <select value={addRole} onChange={e => setAddRole(e.target.value)} className="w-full p-2 border rounded-md bg-gray-50">
                            <option value="student">Student</option>
                            <option value="faculty">Faculty</option>
                        </select>
                    </div>
                    <button type="submit" className="w-full py-2 bg-blue-600 text-white rounded-md font-bold hover:bg-blue-700">Provision Account</button>
                </form>
            )}

            {mode === 'bulk' && (
                <form onSubmit={handleBulkUpload} className="bg-white p-6 rounded-xl border shadow-sm space-y-4 max-w-lg">
                    <div className="flex justify-between items-center border-b pb-2"><h3 className="font-bold text-lg">Bulk Import from CSV</h3><button type="button" onClick={downloadTemplate} className="text-sm text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1"><Download className="w-4 h-4"/> Template</button></div>
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1">Upload CSV (must have 'email' column)</label>
                        <input type="file" accept=".csv" onChange={e => setBulkFile(e.target.files?.[0] || null)} required className="w-full p-2 border rounded-md" />
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1">Fallback Role *</label>
                        <select value={bulkRole} onChange={e => setBulkRole(e.target.value)} className="w-full p-2 border rounded-md bg-gray-50">
                            <option value="student">Student</option>
                            <option value="faculty">Faculty</option>
                        </select>
                    </div>
                    <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-md font-bold hover:bg-emerald-700">Start Provisioning</button>
                </form>
            )}

            {mode === 'list' && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="p-4 border-b bg-gray-50 flex flex-wrap gap-3 items-center">
                        <div className="flex w-full min-w-0 items-center gap-2 rounded-lg border bg-white px-3 py-1.5 sm:flex-1">
                            <Search className="w-4 h-4 text-gray-400" />
                            <input 
                                type="text" 
                                placeholder="Search by name or email..." 
                                className="min-w-0 w-full border-none bg-transparent text-sm outline-none"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                            />
                        </div>
                        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                            <Filter className="w-4 h-4 text-gray-500" />
                            <select value={filterOrigin} onChange={e => setFilterOrigin(e.target.value)} className="min-w-[120px] flex-1 rounded border bg-white p-1.5 text-sm font-medium text-gray-700 sm:flex-none">
                                <option value="all">All Origins</option>
                                <option value="ams">AMS Provisioned</option>
                                <option value="self">Self Signup</option>
                            </select>
                            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="min-w-[120px] flex-1 rounded border bg-white p-1.5 text-sm font-medium text-gray-700 sm:flex-none">
                                <option value="all">All Status</option>
                                <option value="active">Active</option>
                                <option value="suspended">Suspended</option>
                            </select>
                        </div>
                    </div>
                    <div className="w-full min-w-0 overflow-x-auto">
                        <table className="w-full table-fixed border-collapse text-left lg:min-w-[850px]">
                            <thead>
                                <tr className="bg-gray-50 border-b border-gray-100 text-xs uppercase tracking-wider text-gray-500 font-bold">
                                    <th className="px-3 py-4 sm:px-4 lg:w-[24%]">Identity</th>
                                    <th className="px-3 py-4 sm:px-4 hidden lg:table-cell lg:w-[14%]">Role & Origin</th>
                                    <th className="px-3 py-4 sm:px-4 hidden lg:table-cell lg:w-[17%]">System Status</th>
                                    <th className="px-3 py-4 sm:px-4 hidden lg:table-cell lg:w-[18%]">Verification</th>
                                    <th className="px-3 py-4 sm:px-4 text-right hidden lg:table-cell lg:w-[27%]">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">

                                {filteredUsers.map(u => (
                                    <React.Fragment key={u.verified_email}>
                                        <tr 
                                            className="hover:bg-indigo-50/50 transition-colors cursor-pointer lg:cursor-default"
                                            onClick={() => setExpandedRows(prev => ({...prev, [u.verified_email]: !prev[u.verified_email]}))}
                                        >
                                            <td className="px-3 py-4 sm:px-4 w-full min-w-0 lg:w-auto lg:max-w-none">
                                                <div className="flex justify-between items-center w-full">
                                                    <div className="flex-1 min-w-0 pr-2">
                                                        {u.full_name ? (
                                                            <>
                                                                <p className="font-bold text-gray-900 break-words" title={u.full_name}>{u.full_name}</p>
                                                                <p className="text-xs text-gray-500 break-all mt-0.5" title={u.verified_email}>{u.verified_email}</p>
                                                            </>
                                                        ) : (
                                                            <p className="font-bold text-gray-900 truncate" title={u.verified_email}>{u.verified_email}</p>
                                                        )}
                                                        <p className="text-xs text-gray-500 lg:hidden mt-1 flex items-center">
                                                            <span>{u.user_type}</span>
                                                            <span className="inline-block w-1 h-1 rounded-full bg-gray-400 mx-1.5" />
                                                            <span>{(u.account_origin === "ams" || u.account_origin === "admin") ? "Admin" : "Self"}</span>
                                                        </p>
                                                    </div>
                                                    <div className="lg:hidden flex-shrink-0 flex items-center bg-gray-100 rounded-full p-1 border border-gray-200">
                                                        {expandedRows[u.verified_email] ? <ChevronUp className="w-5 h-5 text-gray-600" /> : <ChevronDown className="w-5 h-5 text-gray-600" />}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-3 py-4 sm:px-4 hidden lg:table-cell">
                                                <div className="flex flex-col gap-1">
                                                    <span className={`inline-flex w-fit items-center px-2 py-0.5 rounded text-xs font-bold uppercase ${
                                                        u.user_type === 'faculty' ? 'bg-purple-100 text-purple-800 border border-purple-200' : 'bg-blue-100 text-blue-800 border border-blue-200'
                                                    }`}>
                                                        {u.user_type}
                                                    </span>
                                                    <span className="text-xs text-gray-500 font-medium">Origin: {(u.account_origin === 'ams' || u.account_origin === 'admin') ? 'Admin' : 'Self'}</span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-4 sm:px-4 hidden lg:table-cell">
                                                <div className="flex flex-col gap-1">
                                                    <span className={`inline-flex w-fit items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                                        u.onboarding_completed ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                                    }`}>
                                                        {u.onboarding_completed ? 'Onboarded' : 'Pending Onboarding'}
                                                    </span>
                                                    <span className={`inline-flex w-fit items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                                        u.status === 'active' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                                                    }`}>
                                                        {u.status === 'active' ? 'Access: Active' : 'Access: Suspended'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-4 sm:px-4 hidden lg:table-cell">
                                                {u.user_type === 'faculty' ? (
                                                    <div className="flex items-center gap-1.5">
                                                        {(() => {
                                                            const vStatus = u.faculty_verifications?.find((v: any) => v.status === 'verified')?.status || u.faculty_verifications?.find((v: any) => v.status === 'pending')?.status || u.faculty_verifications?.[0]?.status;
                                                            const isAms = u.account_origin === 'ams' || u.account_origin === 'admin';
                                                            const displayStatus = vStatus === 'verified' ? 'verified' : (vStatus === 'pending' ? 'pending' : (isAms ? 'verified' : 'not submitted'));
                                                            
                                                            return (
                                                                <React.Fragment>
                                                                    {displayStatus === 'verified' ? (
                                                                        <ShieldCheck className="w-4 h-4 text-blue-600" />
                                                                    ) : (
                                                                        <AlertCircle className="w-4 h-4 text-amber-500" />
                                                                    )}
                                                                    <span className={`text-xs font-semibold uppercase tracking-wider ${displayStatus === 'verified' ? 'text-blue-700' : 'text-amber-600'}`}>
                                                                        {displayStatus}
                                                                    </span>
                                                                    {displayStatus === 'pending' && !isAms && (
                                                                        <button 
                                                                            onClick={async (e) => {
                                                                                e.stopPropagation();
                                                                                try {
                                                                                    const res = await fetch('/api/internal/academic/faculty/verify', {
                                                                                        method: 'POST',
                                                                                        headers: { 'Content-Type': 'application/json' },
                                                                                        body: JSON.stringify({ email: u.verified_email })
                                                                                    });
                                                                                    if (res.ok) window.location.reload();
                                                                                } catch(err) { alert('Verification failed'); }
                                                                            }}
                                                                            className="ml-3 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded-md font-bold shadow-sm"
                                                                        >
                                                                            Approve Verification
                                                                        </button>
                                                                    )}
                                                                </React.Fragment>
                                                            );
                                                        })()}
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-1.5">
                                                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                                        <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                                                            Verified
                                                        </span>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-3 py-4 sm:px-4 text-right hidden lg:table-cell">
                                                <div className="flex flex-wrap items-center justify-end gap-2">
                                                    {!u.onboarding_completed && u.must_change_password && (u.account_origin === 'ams' || u.account_origin === 'admin') && (
                                                        <div className="flex items-center gap-2">
                                                            {recentPasswords[u.verified_email] && (
                                                                <div className="flex items-center gap-1.5 bg-green-50 px-2.5 py-1 rounded-md border border-green-200 text-green-700 font-bold font-mono text-xs shadow-sm">
                                                                    <span>{recentPasswords[u.verified_email]}</span>
                                                                    <CopyPasswordButton text={recentPasswords[u.verified_email]} />
                                                                </div>
                                                            )}
                                                            <button 
                                                                disabled={regeneratingEmail === u.verified_email}
                                                                onClick={(e) => { e.stopPropagation(); handleRegeneratePassword(u.verified_email); }} 
                                                                className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors border bg-white text-gray-700 border-gray-300 flex items-center gap-1.5 ${regeneratingEmail === u.verified_email ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100'}`}
                                                            >
                                                                <RefreshCw className={`w-3.5 h-3.5 ${regeneratingEmail === u.verified_email ? 'animate-spin' : ''}`} />
                                                                {regeneratingEmail === u.verified_email ? 'Regen...' : (recentPasswords[u.verified_email] ? 'Regen Again' : 'Regen Pass')}
                                                            </button>
                                                        </div>
                                                    )}
                                                    {u.user_type === 'faculty' && (
                                                        <button disabled={loadingUserId === u.faculty_id} onClick={(e) => { e.stopPropagation(); console.log('Clicked!', u); toggleUserStatus(u.faculty_id, u.status); }} 
                                                            className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors border ${u.status === 'active' ? 'bg-white hover:bg-red-50 text-red-600 border-red-200' : 'bg-white hover:bg-green-50 text-green-600 border-green-200'}`}
                                                        >
                                                            {loadingUserId === u.faculty_id ? (u.status === 'active' ? 'Deactivating...' : 'Activating...') : (u.status === 'active' ? 'Deactivate' : 'Activate')}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                        {expandedRows[u.verified_email] && (
                                            <tr className="lg:hidden bg-indigo-50/20">
                                                <td colSpan={1} className="px-3 py-4 sm:px-4 border-b border-gray-100">
                                                    <div className="space-y-4">
                                                        <div>
                                                            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">System Status</p>
                                                            <div className="flex flex-col gap-1">
                                                                <span className={`inline-flex w-fit items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                                                    u.onboarding_completed ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                                                }`}>
                                                                    {u.onboarding_completed ? 'Onboarded' : 'Pending Onboarding'}
                                                                </span>
                                                                <span className={`inline-flex w-fit items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                                                    u.status === 'active' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                                                                }`}>
                                                                    {u.status === 'active' ? 'Access: Active' : 'Access: Suspended'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        {u.user_type === 'faculty' && (
                                                            <div>
                                                                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Verification</p>
                                                                <div className="flex items-center gap-1.5">
                                                                    {(() => {
                                                                        const vStatus = u.faculty_verifications?.find((v: any) => v.status === 'verified')?.status || u.faculty_verifications?.find((v: any) => v.status === 'pending')?.status || u.faculty_verifications?.[0]?.status;
                                                                        const isAms = u.account_origin === 'ams' || u.account_origin === 'admin';
                                                                        const displayStatus = vStatus === 'verified' ? 'verified' : (vStatus === 'pending' ? 'pending' : (isAms ? 'verified' : 'not submitted'));
                                                                        
                                                                        return (
                                                                            <React.Fragment>
                                                                                {displayStatus === 'verified' ? (
                                                                                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                                                                                ) : (
                                                                                    <AlertCircle className="w-4 h-4 text-amber-500" />
                                                                                )}
                                                                                <span className={`text-xs font-semibold uppercase tracking-wider ${displayStatus === 'verified' ? 'text-blue-700' : 'text-amber-600'}`}>
                                                                                    {displayStatus}
                                                                                </span>
                                                                                {displayStatus === 'pending' && !isAms && (
                                                                                    <button 
                                                                                        onClick={async (e) => {
                                                                                            e.stopPropagation();
                                                                                            try {
                                                                                                const res = await fetch('/api/internal/academic/faculty/verify', {
                                                                                                    method: 'POST',
                                                                                                    headers: { 'Content-Type': 'application/json' },
                                                                                                    body: JSON.stringify({ email: u.verified_email })
                                                                                                });
                                                                                                if (res.ok) window.location.reload();
                                                                                            } catch(err) { alert('Verification failed'); }
                                                                                        }}
                                                                                        className="ml-3 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded-md font-bold shadow-sm"
                                                                                    >
                                                                                        Approve Verification
                                                                                    </button>
                                                                                )}
                                                                            </React.Fragment>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            </div>
                                                        )}
                                                        <div>
                                                            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Actions</p>
                                                            <div className="flex flex-wrap gap-2">
                                                                {!u.onboarding_completed && u.must_change_password && (u.account_origin === 'ams' || u.account_origin === 'admin') && (
                                                                    <div className="flex flex-col items-start gap-2 w-full">
                                                                        {recentPasswords[u.verified_email] && (
                                                                            <div className="flex items-center justify-between gap-3 bg-green-50 px-3 py-2 rounded-lg border border-green-300 text-green-800 font-bold font-mono text-xs shadow-sm w-full">
                                                                                <span className="select-all tracking-wider font-semibold">{recentPasswords[u.verified_email]}</span>
                                                                                <CopyPasswordButton text={recentPasswords[u.verified_email]} />
                                                                            </div>
                                                                        )}
                                                                        <button 
                                                                            disabled={regeneratingEmail === u.verified_email}
                                                                            onClick={(e) => { e.stopPropagation(); handleRegeneratePassword(u.verified_email); }} 
                                                                            className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors border bg-white text-gray-700 border-gray-300 flex items-center gap-1.5 ${regeneratingEmail === u.verified_email ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100'}`}
                                                                        >
                                                                            <RefreshCw className={`w-3.5 h-3.5 ${regeneratingEmail === u.verified_email ? 'animate-spin' : ''}`} />
                                                                            {regeneratingEmail === u.verified_email ? 'Regen...' : (recentPasswords[u.verified_email] ? 'Regen Again' : 'Regen Pass')}
                                                                        </button>
                                                                    </div>
                                                                )}
                                                                {u.user_type === 'faculty' && (
                                                                    <button disabled={loadingUserId === u.faculty_id} onClick={(e) => { e.stopPropagation(); console.log('Clicked!', u); toggleUserStatus(u.faculty_id, u.status); }} 
                                                                        className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors border ${u.status === 'active' ? 'bg-white hover:bg-red-50 text-red-600 border-red-200' : 'bg-white hover:bg-green-50 text-green-600 border-green-200'}`}
                                                                    >
                                                                        {loadingUserId === u.faculty_id ? (u.status === 'active' ? 'Deactivating...' : 'Activating...') : (u.status === 'active' ? 'Deactivate' : 'Activate')}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                ))}
                                {filteredUsers.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-12 text-center text-gray-500 bg-gray-50">
                                            <Users className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                                            <p className="font-medium text-gray-900">No users found</p>
                                            <p className="text-sm mt-1">Try adjusting your search or filters</p>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        
            </div>
    );
}