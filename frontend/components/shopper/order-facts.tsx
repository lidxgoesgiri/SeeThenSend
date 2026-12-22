import { MotionToggle } from "@/components/motion/motion-toggle";
import type { Schema } from "@/lib/api/client";
import { PHOTO_FACTS } from "@/lib/copy/photo";
import { DeletePhoto } from "./delete-photo";

type OrderFactsProps = {
  Title: "h2" | "h3";
  order: Schema<"ShopperOrder">;
  hasMotionToggle: boolean;
  onDeletePhoto: () => Promise<void>;
};

/** What most shoppers never need, below everything they do. */
export const OrderFacts = ({ Title, order, hasMotionToggle, onDeletePhoto }: OrderFactsProps) => (
  <div className="grid grid-cols-1 gap-6 px-4 py-8">
    <section className="grid gap-1">
      <Title className="font-bold">Delivery address</Title>
      <p>
        {order.address.line}, {order.address.city}
      </p>
    </section>
    {order.can_answer && (
      <section className="grid gap-2">
        <Title className="font-bold">What happens to your photo</Title>
        <p>{PHOTO_FACTS}</p>
        <DeletePhoto photo={order.photo} onDelete={onDeletePhoto}>
          Delete my photo
        </DeletePhoto>
      </section>
    )}
    {hasMotionToggle && <MotionToggle className="justify-self-start" />}
  </div>
);
