import type { Metadata } from "next";
import BuildYourOwn from "@/components/BuildYourOwn";

export const metadata: Metadata = {
  title: "Build your own snow gun · Snowgun",
  description: "Enter your pressure washer and air compressor to see whether they can make snow, how much, and which parts you need.",
};

export default function Page() {
  return <BuildYourOwn />;
}
