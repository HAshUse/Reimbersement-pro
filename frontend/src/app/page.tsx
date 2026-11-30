import { redirect } from 'next/navigation';

// Root page redirects based on auth state
// In a real app, check session and redirect accordingly
export default function HomePage() {
  redirect('/login');
}
