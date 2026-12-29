import type { MetadataRoute } from "next";
import { isPublicSite, siteOrigin } from "./public-site";

export default function robots(): MetadataRoute.Robots {
  if (!isPublicSite()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/oauth/"] },
    sitemap: siteOrigin() + "/sitemap.xml",
  };
}
