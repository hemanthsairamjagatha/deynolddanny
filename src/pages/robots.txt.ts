import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const siteBase = (site?.href || 'https://www.deynolddanny.co.in').replace(/\/$/, '');
  const sitemapUrl = `${siteBase}/sitemap.xml`;
  const isStaging = import.meta.env.PUBLIC_ENVIRONMENT === 'staging';

  if (isStaging) {
    return new Response(['User-agent: *', 'Disallow: /', ''].join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /account',
    'Disallow: /account/',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /checkout/',
    'Disallow: /wishlist',
    'Disallow: /search',
    'Disallow: /orders/',
    'Disallow: /track',
    'Disallow: /login',
    'Disallow: /signup',
    'Disallow: /products/live',
    'Disallow: /categories/live',
    'Disallow: /collections/live',
    'Disallow: /pages/live',
    '',
    `Sitemap: ${sitemapUrl}`
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8'
    }
  });
};
