import type { Metadata } from "next";
import { GateFold } from "@/components/landing/gate-fold";
import { HowItWorks } from "@/components/landing/how-it-works";
import { HundredOrders } from "@/components/landing/hundred-orders";
import { Measurements } from "@/components/landing/measurements";
import { Opening } from "@/components/landing/opening";
import { Questions } from "@/components/landing/questions";
import { ScrollMotion } from "@/components/landing/scroll-motion";
import { ShopPhotoRows } from "@/components/landing/shop-photo-rows";
import { WontDo } from "@/components/landing/wont-do";
import { SitePage } from "@/components/site-page";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const SECTIONS = [
  { id: "how", name: "How it works" },
  { id: "wont", name: "What it won't do" },
  { id: "meas", name: "Measurements" },
  { id: "faq", name: "Questions" },
];

export default function Home() {
  return (
    <SitePage sections={SECTIONS}>
      <ScrollMotion />
      <Opening />
      <HowItWorks />
      <ShopPhotoRows />
      <HundredOrders />
      <WontDo />
      <Measurements />
      <GateFold />
      <Questions />
    </SitePage>
  );
}
