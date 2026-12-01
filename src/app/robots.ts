import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/verify', '/status'],
      disallow: ['/admin', '/api'],
    },
    sitemap: 'https://cheyuthafoundation.vercel.app/sitemap.xml',
  };
}
