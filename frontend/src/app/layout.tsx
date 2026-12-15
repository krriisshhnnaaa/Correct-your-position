import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'PostureAI Monitor — Smart Temporal Posture Correction System',
  description:
    'Real-time AI-based posture monitoring web application powered by MediaPipe Pose estimation and an Express/TypeScript TensorFlow.js LSTM network.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Navbar />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
