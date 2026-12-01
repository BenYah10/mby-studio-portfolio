/** MBY Consulting — Independent administrative root layout. */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './admin.css';
export const metadata: Metadata = { title: 'MBY Consulting — Administration', robots: { index: false, follow: false } };
export default function AdminLayout({children}: {children: ReactNode}) {
  return <html lang="fr"><body>{children}</body></html>;
}
