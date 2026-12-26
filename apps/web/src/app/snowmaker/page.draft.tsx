import type { Metadata } from "next";
import SnowGun from "@/components/gun/SnowGun";

export const metadata: Metadata = {
  title: "Snowmaker in 3D · Snowgun",
  description: "Take a homemade snowmaker apart in 3D, see what each part does, and build it one step at a time.",
};

export default function Page() {
  return <SnowGun />;
}
