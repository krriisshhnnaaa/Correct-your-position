import type { Metadata } from 'next';
import { IBM_Plex_Mono, Instrument_Sans } from 'next/font/google';
import { Navbar } from '@/components/Navbar';
import './globals.css';

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'PostureAI — Sitting Posture Studio Monitor',
  description:
    'Real-time sitting posture monitor using MediaPipe Pose landmarks and an Express/TypeScript LSTM temporal classifier.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${ibmPlexMono.variable}`}>
      <body className="min-h-screen antialiased">
        <Navbar />
        <main className="mx-auto max-w-[1440px] px-6 py-6 sm:px-8">{children}</main>
      </body>
    </html>
  );
}
