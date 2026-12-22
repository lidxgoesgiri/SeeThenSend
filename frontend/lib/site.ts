export const REPOSITORY = "https://github.com/lidxgoesgiri/SeeThenSend";

const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** The address everybody is told, also by a copy of the site that is only a preview. */
export const SITE = domain ? `https://${domain}` : "http://localhost:3000";
