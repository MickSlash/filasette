import type { LoaderFunctionArgs } from "@remix-run/node";
import { siteOrigin } from "~/utils/seo.server";

// Regole per i motori di ricerca: fuori le pagine personali, dell'admin e il player; dentro la sitemap.
export function loader({ request }: LoaderFunctionArgs) {
  const body = `User-agent: *
Disallow: /admin
Disallow: /profilo
Disallow: /accedi
Disallow: /registrati
Disallow: /guarda/
Disallow: /premium/conferma
Disallow: /api/
Allow: /

Sitemap: ${siteOrigin(request)}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
