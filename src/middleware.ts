import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_PATHS = ['/ams/login', '/evaluator/login', '/ams/onboarding', '/ams/password-setup', '/ams/reset-password', '/auth/sso', '/'];

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const kcTok = request.cookies.get('p473_kc_token')?.value;
  if (kcTok && kcTok.split('.').length === 3) {
    return NextResponse.next();
  }
  if (PUBLIC_PATHS.some(p => path === p || path.startsWith('/api/'))) {
    return NextResponse.next();
  }
  const loginUrl = path.startsWith('/evaluator') ? '/evaluator/login' : '/ams/login';
  return NextResponse.redirect(new URL(loginUrl, request.url));
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|api|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
