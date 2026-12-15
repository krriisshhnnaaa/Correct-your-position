'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, BarChart3, BrainCircuit, Settings } from 'lucide-react';
import { postureApi } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Monitor', icon: Activity },
  { href: '/training', label: 'Dataset & LSTM', icon: BrainCircuit },
  { href: '/history', label: 'History', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Navbar() {
  const pathname = usePathname();
  const [backendStatus, setBackendStatus] = useState<'checking' | 'ready' | 'offline'>('checking');

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await postureApi.getHealth();
        if (active) {
          setBackendStatus(res.modelReady ? 'ready' : 'checking');
        }
      } catch {
        if (active) setBackendStatus('offline');
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-[rgba(31,27,22,0.09)] bg-[#fdfbf7]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-6 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[#1f1b16] transition-opacity duration-150 hover:opacity-80"
        >
          {/* Signature plumb-line glyph in solid ink */}
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[#1f1b16]"
          >
            <line x1="9" y1="2" x2="9" y2="16" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="9" cy="5.5" r="2" fill="#c2410c" />
            <line x1="5" y1="10" x2="13" y2="10" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span className="text-[16px] font-medium tracking-tight text-[#1f1b16]">
            PostureAI
          </span>
        </Link>

        <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex h-9 items-center gap-2 rounded-[8px] px-3 text-[14px] font-medium whitespace-nowrap transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  active
                    ? 'bg-[#efe9df] text-[#1f1b16] ring-1 ring-[rgba(31,27,22,0.12)]'
                    : 'text-[#5e554a] hover:bg-[#efe9df]/60 hover:text-[#1f1b16]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 text-[12px] sm:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              backendStatus === 'ready'
                ? 'bg-[#16a34a]'
                : backendStatus === 'checking'
                ? 'bg-[#b45309]'
                : 'bg-[#dc2626]'
            }`}
          />
          <span className="font-mono-tabular text-[#5e554a]">
            {backendStatus === 'ready'
              ? 'LSTM ready'
              : backendStatus === 'checking'
              ? 'Connecting'
              : 'Backend offline'}
          </span>
        </div>
      </div>
    </header>
  );
}
