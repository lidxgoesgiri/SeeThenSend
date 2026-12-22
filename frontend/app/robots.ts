import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** The pages that nobody should find say so themselves, and for that they have to be read. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE}/sitemap.xml` };
}
