'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const HOME_BY_ROLE = { operator: '/operator', guard: '/kpp', staff: '/staff' };

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => router.replace(data?.user ? HOME_BY_ROLE[data.user.role] : '/login'))
      .catch(() => router.replace('/login'));
  }, [router]);
  return <div className="wrap muted" style={{ marginTop: 40 }}>Загрузка…</div>;
}
