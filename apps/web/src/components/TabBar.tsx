"use client";

import { usePathname } from "next/navigation";
import { pageLink } from "@/lib/kit";

const TABS = [["", "Forecast"], ["how-it-works", "How it works"], ["snowmaker", "3D model"], ["build", "Build yours"]] as const;

/** The menu fixed to the bottom of every page. */
export default function TabBar() {
  const path = usePathname().replace(/\.html$/, "").replace(/^\/(index)?/, "");
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(([name, label]) => (
        <a key={name} href={name ? pageLink(name) : "./"} aria-current={name === path ? "page" : undefined}>{label}</a>
      ))}
    </nav>
  );
}
