export default function manifest() {
  return {
    name: 'POSANT — Punto de Venta',
    short_name: 'POSANT',
    description: 'POS rápido multitenant para salón y cocina',
    start_url: '/pos',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FCFAF8',
    theme_color: '#FEDB71',
    icons: [
      { src: '/icons/icon-192.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
      { src: '/icons/icon-512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
    ],
  };
}
