import { NextResponse, type NextRequest } from 'next/server'

function parseKeycloakCookie(token: string | undefined): { id: string; email?: string; user_metadata?: any } | null {
  if (!token || token.length > 8192) return null
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(b64))
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) return null
    if (!payload.sub) return null
    return { id: payload.sub, email: payload.email, user_metadata: { onboarding_completed: true } }
  } catch {
    return null
  }
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const authUser = parseKeycloakCookie(request.cookies.get('p473_kc_token')?.value);

  // Check AMS session cookies (ams_admin_session / ams_academic_session)
  let cookieUser: any = null;
  const adminCookie = request.cookies.get("ams_admin_session") || request.cookies.get("ams_academic_session");
  if (adminCookie?.value && adminCookie.value.length <= 8192) {
    try {
      const rawVal = decodeURIComponent(adminCookie.value);
      let parsed: any = null;
      const dotIdx = rawVal.indexOf('.');
      if (rawVal.length <= 8192 && dotIdx > 0 && rawVal.indexOf('.', dotIdx + 1) === -1 && !rawVal.trimStart().startsWith('{')) {
        const body = rawVal.slice(0, dotIdx);
        const sig = rawVal.slice(dotIdx + 1);
        const secret =
          process.env.CONTROL_PLANE_SECRET ||
          process.env.SUPABASE_SERVICE_ROLE_KEY ||
          process.env.AMS_SERVICE_PRIVATE_KEY ||
          null;
        if (secret && body && sig) {
          const enc = new TextEncoder();
          const key = await crypto.subtle.importKey(
            'raw',
            enc.encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
          );
          const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body));
          const bytes = new Uint8Array(mac);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const expectedSig = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          if (sig.length === expectedSig.length) {
            let diff = 0;
            for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
            if (diff === 0) {
              const candidate = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
              const nowSec = Math.floor(Date.now() / 1000);
              const expOk = typeof candidate?.exp === 'number' ? (Number.isFinite(candidate.exp) && nowSec <= candidate.exp) : true;
              const iatOk = typeof candidate?.iat === 'number' ? (Number.isFinite(candidate.iat) && candidate.iat - nowSec <= 300) : true;
              if (expOk && iatOk) parsed = candidate;
            }
          }
        }
      }
      if (parsed && (parsed.user_id || parsed.main_auth_user_id)) {
        cookieUser = {
          id: parsed.user_id || parsed.main_auth_user_id,
          email: parsed.email || "admin@skilllinkr.com",
          user_metadata: { onboarding_completed: true },
          role: parsed.role || (parsed.roles?.includes("SUPER_ADMIN") ? "SUPER_ADMIN" : "INSTITUTION_ADMIN")
        };
      }
    } catch {}
  }

  const effectiveUser = authUser || cookieUser;

  const { pathname } = request.nextUrl
  const rawHost = request.headers.get('host') || '';
  let normHost = rawHost.trim().toLowerCase();
  if (normHost.includes(':')) normHost = normHost.split(':')[0];
  if (normHost.endsWith('.')) normHost = normHost.slice(0, -1);
  if (normHost.endsWith('.skilllinkr.localhost')) {
    normHost = `${normHost.slice(0, -'.skilllinkr.localhost'.length)}.skilllinkr.com`;
  }

  const RESERVED_SUBDOMAINS = new Set([
    'www', 'ams', 'api', 'auth', 'admin', 'app', 'platform', 'mail', 'portal', 'status', 'docs', 'cdn'
  ]);

  // Subdomain rewrite 1: ams.skilllinkr.com -> /control-plane route
  if ((normHost === 'ams.skilllinkr.com' || normHost === 'ams.localhost') && !pathname.startsWith('/api') && !pathname.startsWith('/evaluator') && !pathname.startsWith('/auth')) {
    if (pathname === '/' || pathname === '') {
      const url = request.nextUrl.clone();
      url.pathname = '/control-plane';
      return NextResponse.rewrite(url);
    }
  }

  // Subdomain rewrite 2: *.skilllinkr.com -> /tenant route (Tenant Academic Workspace)
  if (normHost.endsWith('.skilllinkr.com') && !pathname.startsWith('/api') && !pathname.startsWith('/auth') && !pathname.startsWith('/evaluator')) {
    const sub = normHost.slice(0, -'.skilllinkr.com'.length);
    if (sub && !RESERVED_SUBDOMAINS.has(sub)) {
      if (pathname === '/' || pathname === '') {
        const url = request.nextUrl.clone();
        url.pathname = '/tenant';
        return NextResponse.rewrite(url);
      }
    }
  }

  const isTemp = Boolean(effectiveUser?.user_metadata?.must_reset_password || effectiveUser?.user_metadata?.is_temporary_password || effectiveUser?.user_metadata?.onboarding_completed === false);

  // 1. Unauthenticated users trying to access protected routes
  if (!effectiveUser) {
    if (pathname.startsWith('/evaluator') && pathname !== '/evaluator/login') {
      const url = request.nextUrl.clone()
      url.pathname = '/evaluator/login'
      const redirectResponse = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((c) => {
        redirectResponse.cookies.set(c.name, c.value, c)
      })
      return redirectResponse
    } else if (
      (pathname.startsWith('/ams') || pathname.startsWith('/control-plane') || pathname.startsWith('/tenant')) && 
      pathname !== '/ams/login' && 
      pathname !== '/ams/reset-password' && 
      pathname !== '/ams/password-setup'
    ) {
      const url = request.nextUrl.clone()
      url.pathname = '/ams/login'
      const redirectResponse = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((c) => {
        redirectResponse.cookies.set(c.name, c.value, c)
      })
      return redirectResponse
    } else if (pathname.startsWith('/main')) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return NextResponse.redirect(url)
    }
  }

  // 2. User authenticated with temporary password -> MUST complete OTP and password setup before entering portal
  if (effectiveUser && isTemp) {
    if (pathname.startsWith('/ams') && pathname !== '/ams/password-setup') {
      const url = request.nextUrl.clone()
      url.pathname = '/ams/password-setup'
      if (effectiveUser.email && !url.searchParams.get('email')) {
        url.searchParams.set('email', effectiveUser.email)
      }
      const redirectResponse = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((c) => {
        redirectResponse.cookies.set(c.name, c.value, c)
      })
      return redirectResponse
    }
  }

  // 3. User authenticated with permanent password visiting login or setup pages -> redirect to Control Plane or AMS portal
  if (effectiveUser && !isTemp) {
    if (pathname === '/ams/login' || pathname === '/ams/password-setup') {
      const url = request.nextUrl.clone()
      url.pathname = effectiveUser.role === 'SUPER_ADMIN' ? '/control-plane' : '/tenant';
      const redirectResponse = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((c) => {
        redirectResponse.cookies.set(c.name, c.value, c)
      })
      return redirectResponse
    }
  }

  if (effectiveUser && pathname === '/evaluator/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/evaluator'
    const redirectResponse = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((c) => {
      redirectResponse.cookies.set(c.name, c.value, c)
    })
    return redirectResponse
  }

  return supabaseResponse
}
