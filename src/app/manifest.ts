import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    // Installs made before `id` was set are identified by their start URL. Keep both as `/home`.
    id: '/home',
    name: 'Fitness Mage',
    short_name: 'Fitness Mage',
    description: 'Track your food, water and macros',
    start_url: '/home',
    display: 'standalone',
    background_color: '#0b1424',
    theme_color: '#0b1424',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
