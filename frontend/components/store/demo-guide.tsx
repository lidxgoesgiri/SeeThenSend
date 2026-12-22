const STEPS = ["Prepare the message", "Open it on the phone and answer", "Watch the order change"];

/** The one line that turns a visitor into the store and the shopper. */
export const DemoGuide = () => (
  <ol className="flex flex-wrap gap-x-4 text-small text-caption">
    {STEPS.map((step, i) => (
      <li key={step}>
        <b className="text-ink">{i + 1}</b> {step}
      </li>
    ))}
  </ol>
);
