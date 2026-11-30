import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import Credentials from 'next-auth/providers/credentials';
import { api } from '@/lib/api';

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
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
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === 'google' && profile) {
        try {
          const { accessToken } = await api.googleAuth({
            googleId: profile.sub!,
            email: profile.email!,
            name: profile.name!,
            image: profile.picture,
          });
          api.setToken(accessToken);
          return true;
        } catch (error) {
          console.error('Backend auth failed:', error);
          return false;
        }
      }
      return true;
    },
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
        try {
          const { user: apiUser, accessToken } = await api.googleAuth({
            googleId: profile.sub!,
            email: profile.email!,
            name: profile.name!,
            image: profile.picture,
          });
          token.role = apiUser.role;
          token.accessToken = accessToken;
          api.setToken(accessToken);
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
