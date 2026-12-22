import { cn } from "@/lib/utils";

const STEP = "[counter-increment:step] before:mr-1 before:font-bold before:text-ink before:content-[counter(step)]";

type DemoGuideProps = { isOrderOpen: boolean };

/** The one line that turns a visitor into the store and the shopper. It counts only the steps that this screen needs. */
export const DemoGuide = ({ isOrderOpen }: DemoGuideProps) => (
  <ol className="flex flex-wrap gap-x-4 text-small text-caption [counter-reset:step]">
    {/* A wide screen opens one by itself, next to the list. */}
    {!isOrderOpen && <li className={cn(STEP, "xl:hidden")}>Open an order</li>}
    <li className={STEP}>Prepare the message</li>
    <li className={STEP}>
      Open it <span className="max-lg:hidden">on the phone</span>
      <span className="lg:hidden">as the shopper</span> and answer
    </li>
    <li className={STEP}>Watch the order change</li>
  </ol>
);
