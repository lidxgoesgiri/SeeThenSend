import type { Metadata } from "next";
import { Shop } from "@/components/store/shop";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage() {
  return <Shop />;
}
