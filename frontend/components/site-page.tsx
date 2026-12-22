import type { ReactNode } from "react";
import { SiteFooter } from "./site-footer";
import { SiteRail, type Section } from "./site-rail";

type SitePageProps = {
  /** Where the rail leads on this page. */
  sections: Section[];
  /** Off where the page tells what the study compares: whoever has read that can no longer take part. */
  asksForVolunteers?: boolean;
  children: ReactNode;
};

/** The pages for whoever wants to know what this is: a rail beside them, the footer below. */
export const SitePage = ({ sections, asksForVolunteers = true, children }: SitePageProps) => (
  <div className="lg:grid lg:grid-cols-[13.75rem_minmax(0,1fr)] xl:grid-cols-[18.75rem_minmax(0,1fr)]">
    <SiteRail sections={sections} />
    <div>
      <main id="main">{children}</main>
      <SiteFooter asksForVolunteers={asksForVolunteers} />
    </div>
  </div>
);
