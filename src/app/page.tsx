'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { FinSpaceLoader } from '@/components/ui/FinSpaceLoader';

export default function HomePage() {
  const { firebaseUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      router.replace(firebaseUser ? '/dashboard' : '/login');
    }
  }, [firebaseUser, loading, router]);

  return <FinSpaceLoader label="Opening FinSpace..." />;
}
