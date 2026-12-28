import type { Metadata } from "next";
import SnowMap from "@/components/map/SnowMap";

export const metadata: Metadata = {
  title: "Snow map · Snowgun",
  description: "How deep the snow is, and how much water it holds, anywhere in the lower 48 states. Updated daily from NOAA’s snow analysis.",
};

export default function Page() {
  return <SnowMap />;
}
