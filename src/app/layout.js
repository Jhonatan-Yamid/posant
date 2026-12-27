import { Geist } from 'next/font/google';
import './globals.css';
import PwaRegister from '@/ui/pwa/PwaRegister';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

export const metadata = {
  title: 'POSANT',
  description: 'Punto de venta multitenant rápido para salón y cocina',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'POSANT' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FEDB71',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" data-theme="LIGHT" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-bg text-ink">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
