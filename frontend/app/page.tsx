import { GateFold } from "@/components/landing/gate-fold";
import { HowItWorks } from "@/components/landing/how-it-works";
import { HundredOrders } from "@/components/landing/hundred-orders";
import { Measurements } from "@/components/landing/measurements";
import { Opening } from "@/components/landing/opening";
import { Questions } from "@/components/landing/questions";
import { ScrollMotion } from "@/components/landing/scroll-motion";
import { ShopPhotoRows } from "@/components/landing/shop-photo-rows";
import { SiteRail } from "@/components/landing/site-rail";
import { WontDo } from "@/components/landing/wont-do";
import { SiteFooter } from "@/components/site-footer";

export default function Home() {
  return (
    <div className="lg:grid lg:grid-cols-[13.75rem_minmax(0,1fr)] xl:grid-cols-[18.75rem_minmax(0,1fr)]">
      <ScrollMotion />
      <SiteRail />
      <div>
        <main id="main">
          <Opening />
          <HowItWorks />
          <ShopPhotoRows />
          <HundredOrders />
          <WontDo />
          <Measurements />
          <GateFold />
          <Questions />
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
