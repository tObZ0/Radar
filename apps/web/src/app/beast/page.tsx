import type { Metadata } from "next";
import { BeastPage } from "@/components/beast/beast-page";
import { BEAST_NAME } from "@/lib/beast/name";
import "./beast.css";

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const origin = process.env.APP_URL || (vercelHost && `https://${vercelHost}`);

export const metadata: Metadata = {
  metadataBase: origin ? new URL(origin) : undefined,
  title: { absolute: `${BEAST_NAME}: One block. One step.` },
  description: `${BEAST_NAME} walks the Bitcoin blockchain, one step per block, eating as it goes.`,
  icons: { icon: "/brand/beast-mark.svg" },
};

export default function Page() {
  return <BeastPage />;
}
