import { getMainAppUrl } from "@/lib/notifications/notification-engine";
// University & Domain Management Control Plane Service in AMS
// Global Super Admin Exclusive Authority with Main SkillLinkr S2S Runtime Synchronization

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getAmsServiceToken } from '@/lib/ams-jwt';

export type UniversityRecord = {
  id: string;
  code: string;
  name: string;
  short_name?: string;
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  status: string;
  main_sync_status: string;
  last_sync_at?: string;
  last_sync_error?: string;
  created_at: string;
  domains: Array<{
    id: string;
    domain: string;
    active: boolean;
    is_primary: boolean;
  }>;
  superAdminEmail?: string;
};

function normalizeDomain(raw: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

/**
 * Dispatches an S2S call to Main SkillLinkr to synchronize institution / domain changes.
 */
async function syncToMain(action: string, payload: any): Promise<{ success: boolean; error?: string }> {
  try {
    const mainUrl = getMainAppUrl();
    const token = await getAmsServiceToken({
      sub: 'ams-institution-control-plane',
      purpose: 'institution-sync'
    });

    const res = await fetch(`${mainUrl}/api/internal/ams/institutions/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ action, ...payload })
    });

    if (res.ok) {
      return { success: true };
    } else {
      const errText = await res.text();
      return { success: false, error: `Main sync returned ${res.status}: ${errText}` };
    }
  } catch (err: any) {
    return { success: false, error: `Main unreachable: ${err.message}` };
  }
}

/**
 * Lists all universities with their domains, Super Academic Admin email, and sync status.
 */
export async function listUniversities(): Promise<UniversityRecord[]> {
  const { data: insts, error: instErr } = await supabaseAdmin
    .from('institutions')
    .select('*')
    .order('name', { ascending: true });

  if (instErr || !insts) {
    return [];
  }

  const { data: domains } = await supabaseAdmin
    .from('institution_domains')
    .select('id, institution_id, domain, active, is_primary');

  const domainMap = new Map<string, any[]>();
  for (const d of domains || []) {
    if (!domainMap.has(d.institution_id)) {
      domainMap.set(d.institution_id, []);
    }
    domainMap.get(d.institution_id)!.push(d);
  }

  // Fetch Super Academic Admin role assignments
  const { data: roles } = await supabaseAdmin
    .from('institution_role_assignments')
    .select('institution_id, user_email, role')
    .eq('role', 'SUPER_ACADEMIC_ADMIN')
    .eq('status', 'active');

  const superAdminMap = new Map<string, string>();
  for (const r of roles || []) {
    superAdminMap.set(r.institution_id, r.user_email);
  }

  return insts.map((i: any) => ({
    id: i.id,
    code: i.code || i.short_name || 'UNIV',
    name: i.name,
    short_name: i.short_name || i.code,
    city: i.city,
    state: i.state,
    country: i.country || 'India',
    website: i.website,
    status: i.status || 'active',
    main_sync_status: i.main_sync_status || 'SYNCED',
    last_sync_at: i.last_sync_at,
    last_sync_error: i.last_sync_error,
    created_at: i.created_at,
    domains: domainMap.get(i.id) || [],
    superAdminEmail: superAdminMap.get(i.id)
  }));
}

/**
 * Creates a new University and primary domain, and automatically synchronizes to Main.
 */
export async function createUniversity(params: {
  name: string;
  code: string;
  short_name?: string;
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  primaryDomain: string;
  additionalDomains?: string[];
  actorEmail: string;
}): Promise<{ success: boolean; institutionId?: string; error?: string }> {
  const cleanDomain = normalizeDomain(params.primaryDomain);
  if (!cleanDomain) {
    return { success: false, error: 'Primary email domain is required.' };
  }

  // 1. Check domain uniqueness across active institutions
  const { data: existingDomain } = await supabaseAdmin
    .from('institution_domains')
    .select('id, domain, institution_id')
    .eq('domain', cleanDomain)
    .eq('active', true)
    .maybeSingle();

  if (existingDomain) {
    return {
      success: false,
      error: `Domain "${cleanDomain}" is already assigned to another active institution.`
    };
  }

  // 2. Insert institution into AMS DB
  const { data: newInst, error: instErr } = await supabaseAdmin
    .from('institutions')
    .insert({
      code: params.code.trim().toUpperCase(),
      name: params.name.trim(),
      short_name: (params.short_name || params.code).trim().toUpperCase(),
      city: params.city?.trim() || null,
      state: params.state?.trim() || null,
      country: params.country?.trim() || 'India',
      website: params.website?.trim() || null,
      status: 'active',
      main_sync_status: 'PENDING_SYNC'
    })
    .select('id')
    .single();

  if (instErr || !newInst) {
    return { success: false, error: `Failed to create university: ${instErr?.message}` };
  }

  const instId = newInst.id;

  // 3. Insert primary domain
  await supabaseAdmin
    .from('institution_domains')
    .insert({
      institution_id: instId,
      domain: cleanDomain,
      active: true,
      is_primary: true
    });

  // 4. Insert additional domains if provided
  const allDomains = [{ domain: cleanDomain, isPrimary: true }];
  if (Array.isArray(params.additionalDomains)) {
    for (const rawAdd of params.additionalDomains) {
      const cleanAdd = normalizeDomain(rawAdd);
      if (cleanAdd && cleanAdd !== cleanDomain) {
        await supabaseAdmin
          .from('institution_domains')
          .insert({
            institution_id: instId,
            domain: cleanAdd,
            active: true,
            is_primary: false
          });
        allDomains.push({ domain: cleanAdd, isPrimary: false });
      }
    }
  }

  // 5. Synchronize to Main SkillLinkr via S2S
  const syncResult = await syncToMain('CREATE_INSTITUTION', {
    institution: {
      id: instId,
      code: params.code.trim().toUpperCase(),
      name: params.name.trim(),
      short_name: params.short_name?.trim() || params.code.trim(),
      city: params.city?.trim(),
      state: params.state?.trim(),
      country: params.country?.trim() || 'India',
      website: params.website?.trim(),
      status: 'active',
      domains: allDomains
    }
  });

  // Update sync status in AMS
  await supabaseAdmin
    .from('institutions')
    .update({
      main_sync_status: syncResult.success ? 'SYNCED' : 'SYNC_FAILED',
      last_sync_at: new Date().toISOString(),
      last_sync_error: syncResult.error || null
    })
    .eq('id', instId);

  return {
    success: true,
    institutionId: instId,
    error: syncResult.success ? undefined : `University created, but Main sync had warning: ${syncResult.error}`
  };
}

/**
 * Adds an email domain to an existing university and synchronizes to Main.
 */
export async function addUniversityDomain(params: {
  institutionId: string;
  domain: string;
  isPrimary?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const cleanDomain = normalizeDomain(params.domain);
  if (!cleanDomain) {
    return { success: false, error: 'Domain cannot be empty.' };
  }

  // Check uniqueness across active institutions
  const { data: existing } = await supabaseAdmin
    .from('institution_domains')
    .select('id, institution_id, active')
    .eq('domain', cleanDomain)
    .maybeSingle();

  if (existing && existing.active && existing.institution_id !== params.institutionId) {
    return { success: false, error: `Domain "${cleanDomain}" belongs to another active university.` };
  }

  const { error } = await supabaseAdmin
    .from('institution_domains')
    .upsert({
      institution_id: params.institutionId,
      domain: cleanDomain,
      active: true,
      is_primary: Boolean(params.isPrimary)
    }, { onConflict: 'domain' });

  if (error) {
    return { success: false, error: error.message };
  }

  // Sync to Main S2S
  await syncToMain('ADD_DOMAIN', {
    institutionId: params.institutionId,
    domain: { domain: cleanDomain, isPrimary: Boolean(params.isPrimary) }
  });

  return { success: true };
}

/**
 * Deactivates an email domain (soft deactivation, never deletes existing users).
 */
export async function deactivateUniversityDomain(domain: string): Promise<{
  success: boolean;
  isLastDomain?: boolean;
  error?: string;
}> {
  const cleanDomain = normalizeDomain(domain);
  if (!cleanDomain) return { success: false, error: 'Domain required.' };

  const { data: domRecord } = await supabaseAdmin
    .from('institution_domains')
    .select('institution_id')
    .eq('domain', cleanDomain)
    .maybeSingle();

  let isLastDomain = false;
  if (domRecord) {
    const { count } = await supabaseAdmin
      .from('institution_domains')
      .select('id', { count: 'exact', head: true })
      .eq('institution_id', domRecord.institution_id)
      .eq('active', true);

    if (count !== null && count <= 1) {
      isLastDomain = true;
    }
  }

  await supabaseAdmin
    .from('institution_domains')
    .update({ active: false })
    .eq('domain', cleanDomain);

  await syncToMain('DEACTIVATE_DOMAIN', { domain: cleanDomain });

  return { success: true, isLastDomain };
}

/**
 * Reactivates an email domain.
 */
export async function reactivateUniversityDomain(domain: string): Promise<{ success: boolean; error?: string }> {
  const cleanDomain = normalizeDomain(domain);
  if (!cleanDomain) return { success: false, error: 'Domain required.' };

  await supabaseAdmin
    .from('institution_domains')
    .update({ active: true })
    .eq('domain', cleanDomain);

  await syncToMain('REACTIVATE_DOMAIN', { domain: cleanDomain });

  return { success: true };
}

/**
 * Deactivates a university (soft deactivation, retains all historical records).
 */
export async function deactivateUniversity(institutionId: string): Promise<{ success: boolean; error?: string }> {
  await supabaseAdmin
    .from('institutions')
    .update({ status: 'inactive' })
    .eq('id', institutionId);

  await supabaseAdmin
    .from('institution_domains')
    .update({ active: false })
    .eq('institution_id', institutionId);

  await syncToMain('DEACTIVATE_INSTITUTION', { institutionId });

  return { success: true };
}

/**
 * Reactivates a university.
 */
export async function reactivateUniversity(institutionId: string): Promise<{ success: boolean; error?: string }> {
  await supabaseAdmin
    .from('institutions')
    .update({ status: 'active' })
    .eq('id', institutionId);

  await supabaseAdmin
    .from('institution_domains')
    .update({ active: true })
    .eq('institution_id', institutionId);

  await syncToMain('REACTIVATE_INSTITUTION', { institutionId });

  return { success: true };
}