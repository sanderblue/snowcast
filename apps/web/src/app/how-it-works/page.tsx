import type { Metadata } from "next";
import HowItWorks from "@/components/HowItWorks";

export const metadata: Metadata = {
  title: "How a snow gun works · Snowgun",
  description: "Mist, ice seeds and cold air: an interactive look at how a backyard snow gun turns water into snow, and why wet bulb decides.",
};

export default function Page() {
  return <HowItWorks />;
}
