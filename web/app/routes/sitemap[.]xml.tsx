import type { LoaderFunctionArgs } from "@remix-run/node";
import { getFullCatalog } from "~/utils/catalogCache";
import { siteOrigin } from "~/utils/seo.server";

// Sitemap per i motori di ricerca: home, sezioni e la scheda di ogni titolo pubblicato.
// Il catalogo è quello tenuto in memoria sul server (aggiornato ogni ora).

const SECTIONS = ["/", "/anime", "/film", "/serietv"];

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Data nel formato della sitemap (solo il giorno) */
const day = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

export async function loader({ request }: LoaderFunctionArgs) {
  const site = siteOrigin(request);
  const catalog = await getFullCatalog().catch(() => []);

  const urls = [
    ...SECTIONS.map((path) => ({ loc: `${site}${path}`, lastmod: null as string | null, priority: path === "/" ? "1.0" : "0.8" })),
    ...catalog.map((item) => ({ loc: `${site}${item.absolute_url}`, lastmod: day(item.aggiornato), priority: "0.6" })),
  ];

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""}
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // Se il catalogo non era raggiungibile la sitemap è ridotta: meglio non tenerla a lungo
      "Cache-Control": catalog.length ? "public, max-age=3600" : "no-store",
    },
  });
}
