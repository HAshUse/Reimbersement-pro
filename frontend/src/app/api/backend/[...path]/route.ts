import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const AUTH_SECRET = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;

export const maxDuration = 60;

async function proxy(req: NextRequest, { params }: { params: { path: string[] } }) {
  // Read the backend JWT from the encrypted HTTP-only NextAuth cookie; never expose it to browser JS
  const isSecure = (req.headers.get('x-forwarded-proto') || req.nextUrl.protocol).startsWith('https');
  const token =
    (await getToken({ req, secret: AUTH_SECRET, secureCookie: isSecure })) ??
    (await getToken({ req, secret: AUTH_SECRET, secureCookie: !isSecure }));
  const accessToken = typeof token?.accessToken === 'string' ? token.accessToken : undefined;

  if (!accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Block path traversal segments
  if (params.path.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('\\'))) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
  }

  const targetUrl = `${API_URL}/api/${params.path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${accessToken}`);
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  let backendRes: Response;
  try {
    backendRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      cache: 'no-store',
    });
    if (backendRes.status === 502 || backendRes.status === 503 || backendRes.status === 504) {
      await new Promise((r) => setTimeout(r, 2000));
      backendRes = await fetch(targetUrl, {
        method: req.method,
        headers,
        body,
        cache: 'no-store',
      });
    }
  } catch (error) {
    console.error('[Backend proxy] Upstream request failed:', error);
    return NextResponse.json(
      { error: 'Backend is temporarily unavailable. Please try again.' },
      { status: 502 }
    );
  }

  const resHeaders = new Headers();
  const resType = backendRes.headers.get('content-type');
  if (resType) resHeaders.set('Content-Type', resType);

  return new NextResponse(await backendRes.arrayBuffer(), {
    status: backendRes.status,
    headers: resHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
