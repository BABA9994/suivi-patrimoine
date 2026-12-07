import type { Metadata, Viewport } from 'next';
import './globals.css';

// Titre neutre : rien n'indique ce que contient le site.
export const metadata: Metadata = {
  title: '—',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
