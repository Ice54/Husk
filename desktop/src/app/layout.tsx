import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Husk',
  description: 'Local game library backup and restore',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
