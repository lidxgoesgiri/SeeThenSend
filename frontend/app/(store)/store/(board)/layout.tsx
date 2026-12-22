import { Board } from "@/components/store/board";

/** The pages below are empty: they only make the board's addresses open directly. */
export default function BoardLayout({ children }: LayoutProps<"/store">) {
  return (
    <>
      <Board />
      {children}
    </>
  );
}
