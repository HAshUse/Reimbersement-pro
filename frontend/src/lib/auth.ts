import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import Credentials from 'next-auth/providers/credentials';
import { api } from '@/lib/api';

const demoProvider = Credentials({
  id: 'demo',
  name: 'Demo Login',
  credentials: {
    role: { label: 'Role', type: 'text' },
  },
  async authorize(credentials) {
    const role = credentials?.role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE';
    try {
      const { user, accessToken } = await api.demoLogin(role);
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: user.role,
        accessToken,
      } as any;
    } catch (error) {
      console.error('Demo login failed:', error);
      return null;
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
    ...(process.env.NEXT_PUBLIC_DEMO_MODE === 'true' ? [demoProvider] : []),
  ],
  callbacks: {
    async session({ session, token }) {
      if (session.user && token) {
        (session.user as any).id = token.sub;
        (session.user as any).role = (token as any).role || 'EMPLOYEE';
        (session.user as any).accessToken = (token as any).accessToken;
      }
      return session;
    },
    async jwt({ token, user, account, profile }) {
      if (user && (user as any).accessToken) {
        token.role = (user as any).role;
        token.accessToken = (user as any).accessToken;
      }
      if (account?.provider === 'google' && profile) {
        if (profile.email_verified === false) return token;
        const internalSecret =
          process.env.INTERNAL_AUTH_SECRET ||
          (process.env.NODE_ENV === 'production' ? '' : 'reimbursepro-dev-internal-secret');
        if (!internalSecret) {
          console.error('Missing INTERNAL_AUTH_SECRET in production');
          return token;
        }
        try {
          const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
          const res = await fetch(`${apiUrl}/api/auth/google`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-internal-auth': internalSecret,
            },
            body: JSON.stringify({
              googleId: profile.sub!,
              email: profile.email!,
              name: profile.name!,
              image: profile.picture,
            }),
          });
          if (res.ok) {
            const { user: apiUser, accessToken } = await res.json();
            token.role = apiUser.role;
            token.accessToken = accessToken;
          }
        } catch {}
      }
      return token;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
});
