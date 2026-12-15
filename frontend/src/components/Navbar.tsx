'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, BrainCircuit, BarChart3, Settings, ShieldCheck } from 'lucide-react';
import { postureApi } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Live Monitor', icon: Activity },
  { href: '/training', label: 'LSTM & Dataset Lab', icon: BrainCircuit },
  { href: '/history', label: 'History & Analytics', icon: BarChart3 },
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
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0f17]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-slate-100">
                PostureAI Monitor
              </span>
              <span className="hidden rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300 sm:inline-block">
                MediaPipe + LSTM
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Ergonomic awareness tool &bull; Temporal posture analysis
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ring-1 ${
              backendStatus === 'ready'
                ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30'
                : backendStatus === 'checking'
                ? 'bg-amber-500/10 text-amber-300 ring-amber-500/30'
                : 'bg-rose-500/10 text-rose-300 ring-rose-500/30'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                backendStatus === 'ready'
                  ? 'bg-emerald-400'
                  : backendStatus === 'checking'
                  ? 'animate-pulse bg-amber-400'
                  : 'bg-rose-400'
              }`}
            />
            {backendStatus === 'ready'
              ? 'Express LSTM Ready'
              : backendStatus === 'checking'
              ? 'Connecting Backend...'
              : 'Backend Offline'}
          </span>
        </div>
      </div>
    </header>
  );
}
