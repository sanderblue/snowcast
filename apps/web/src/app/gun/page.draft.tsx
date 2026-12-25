import type { Metadata } from "next";
import SnowGun from "@/components/gun/SnowGun";

export const metadata: Metadata = {
  title: "Snow gun in 3D · Snowgun",
  description: "Take a homemade snow gun apart in 3D, see what each part does, and build it one step at a time.",
};

export default function Page() {
  return <SnowGun />;
}
