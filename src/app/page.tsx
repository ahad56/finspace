'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';

export default function HomePage() {
  const { firebaseUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      router.replace(firebaseUser ? '/dashboard' : '/login');
    }
  }, [firebaseUser, loading, router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white p-6">
      <img
        src="/brand/finspace-logo-full.png"
        alt="FinSpace"
        className="h-20 w-auto object-contain mb-4"
      />
      <p className="text-sm text-slate-500">Loading FinSpace...</p>
    </div>
  );
}
