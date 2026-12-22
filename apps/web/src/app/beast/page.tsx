import type { Metadata } from "next";
import { BeastPage } from "@/components/beast/beast-page";
import { BEAST_NAME } from "@/lib/beast/name";
import "./beast.css";

export const metadata: Metadata = {
  title: { absolute: `${BEAST_NAME}: One block. One step.` },
  description: `${BEAST_NAME} walks the Bitcoin blockchain, one step per block, eating as it goes.`,
  icons: { icon: "/brand/beast-mark.svg" },
};

export default function Page() {
  return <BeastPage />;
}
