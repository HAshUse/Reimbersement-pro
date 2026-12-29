import NextAuth, { CredentialsSignin } from 'next-auth';
import Google from 'next-auth/providers/google';
import Credentials from 'next-auth/providers/credentials';

class ServerWakingError extends CredentialsSignin {
  code = 'server_waking';
}

class ServerError extends CredentialsSignin {
  code = 'server_error';
}

class RateLimitedError extends CredentialsSignin {
  code = 'rate_limited';
}

class InvalidCredentialsError extends CredentialsSignin {
  constructor(attemptsLeft: number) {
    super();
    this.code = `invalid_credentials_${attemptsLeft}`;
  }
}

async function exchangeGoogleUser(profile: {
  sub?: string | null;
  email?: string | null;
  name?: string | null;
  picture?: string | null;
  email_verified?: boolean | null;
}) {
  if (profile.email_verified !== true || !profile.sub || !profile.email) {
    return null;
  }
  const internalSecret =
    process.env.INTERNAL_AUTH_SECRET ||
    (process.env.NODE_ENV === 'production' ? '' : 'reimbursepro-dev-internal-secret');
  if (!internalSecret) {
    console.error('Missing INTERNAL_AUTH_SECRET in production');
    return null;
  }
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
  const res = await fetch(`${apiUrl}/api/auth/google`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-internal-auth': internalSecret,
    },
    body: JSON.stringify({
      googleId: profile.sub,
      email: profile.email,
      name: profile.name || profile.email,
      image: profile.picture || undefined,
    }),
  });
  if (!res.ok) return null;
  const { user: apiUser, accessToken } = await res.json();
  if (!accessToken || !apiUser?.id) return null;
  return { id: apiUser.id as string, role: apiUser.role as string, accessToken: accessToken as string };
}

const emailPasswordProvider = Credentials({
  id: 'credentials',
  name: 'Email and Password',
  credentials: {
    email: { label: 'Email', type: 'email' },
    password: { label: 'Password', type: 'password' },
  },
  async authorize(credentials) {
    const email = typeof credentials?.email === 'string' ? credentials.email.trim() : '';
    const password = typeof credentials?.password === 'string' ? credentials.password : '';
    if (!email || !password) return null;

    try {
      const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
      let res: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await fetch(`${apiUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        if (res.status !== 502 && res.status !== 503 && res.status !== 504) break;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 2000));
      }
      if (!res || res.status === 502 || res.status === 503 || res.status === 504) {
        console.error('Login backend unavailable:', res?.status, res?.headers.get('x-render-routing'));
        throw new ServerWakingError();
      }
      if (res.status === 429) {
        throw new RateLimitedError();
      }
      if (res.status >= 500) {
        console.error('Login backend error:', res.status);
        throw new ServerError();
      }
      if (!res.ok) {
        if (res.status === 401) {
          const errData = await res.json().catch(() => null);
          if (typeof errData?.attemptsLeft === 'number') {
            throw new InvalidCredentialsError(errData.attemptsLeft);
          }
        }
        return null;
      }
      const { user, accessToken } = await res.json();
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: user.role,
        accessToken,
      } as any;
    } catch (error) {
      if (
        error instanceof ServerWakingError ||
        error instanceof ServerError ||
        error instanceof RateLimitedError ||
        error instanceof InvalidCredentialsError
      ) {
        throw error;
      }
      console.error('Login failed:', error);
      throw new ServerWakingError();
    }
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  // Match backend JWT expiry (8h) so sessions don't stay half-logged-in after token expiry
  session: { maxAge: 8 * 60 * 60 },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    emailPasswordProvider,
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'google') return true;
      if (!profile) return false;
      try {
        const exchanged = await exchangeGoogleUser(profile);
        if (!exchanged) return false;
        user.id = exchanged.id;
        (user as any).role = exchanged.role;
        (user as any).accessToken = exchanged.accessToken;
        return true;
      } catch (error) {
        console.error('Google auth exchange failed:', error);
        return false;
      }
    },
    async session({ session, token }) {
      if (session.user && token) {
        (session.user as any).id = token.sub;
        (session.user as any).role = (token as any).role || 'EMPLOYEE';
      }
      return session;
    },
    async jwt({ token, user, account, profile }) {
      if (user) {
        let authData = (user as any).accessToken
          ? { id: user.id, role: (user as any).role, accessToken: (user as any).accessToken }
          : null;
        // Fallback in case NextAuth clones `user` between signIn() and jwt()
        if (!authData && account?.provider === 'google' && profile) {
          authData = await exchangeGoogleUser(profile);
        }
        if (!authData?.accessToken) {
          throw new Error('Missing backend access token');
        }
        token.sub = authData.id;
        token.role = authData.role;
        token.accessToken = authData.accessToken;
      }
      return token;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
});
