import type { ReactNode } from "react";
import { SiteBar, type Section } from "./site-bar";
import { SiteFooter } from "./site-footer";

type SitePageProps = {
  /** Where the bar leads on this page. */
  sections: Section[];
  /** Off where the page tells what the study compares: whoever has read that can no longer take part. */
  asksForVolunteers?: boolean;
  children: ReactNode;
};

/** The pages for whoever wants to know what this is: a bar above them, the footer below. */
export const SitePage = ({ sections, asksForVolunteers = true, children }: SitePageProps) => (
  <>
    <SiteBar sections={sections} />
    <main id="main">{children}</main>
    <SiteFooter asksForVolunteers={asksForVolunteers} />
  </>
);
