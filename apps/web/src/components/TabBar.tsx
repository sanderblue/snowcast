"use client";

import { usePathname } from "next/navigation";
import { tap } from "@/lib/haptics";
import { pageLink } from "@/lib/kit";
import { Icon } from "./Icon";

const TABS = [
  ["", "Forecast", "M7 15.5a4 4 0 0 1-.4-8A5.8 5.8 0 0 1 17.7 9a3.3 3.3 0 0 1-.4 6.5M8.5 19v.01M12 16v.01M12 21v.01M15.5 19v.01"],
  ["how-it-works", "How it works", "M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"],
  ["snowmaker", "3D model", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  ["build", "Build yours", "M15 6a4.5 4.5 0 0 0-6 5.7l-5.3 5.3a2.1 2.1 0 0 0 3 3l5.3-5.3A4.5 4.5 0 0 0 17.9 9l-2.8 2.7-2.7-2.7z"],
] as const;

/** The menu fixed to the bottom of every page but the snow map, which has the whole screen and its own way back. */
export default function TabBar() {
  const path = usePathname().replace(/\.html$/, "").replace(/^\/(index)?/, "");
  if (path === "map") return null;
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(([name, label, icon]) => (
        <a key={name} href={pageLink(name)} aria-current={name === path ? "page" : undefined} onClick={() => tap("tick")}><Icon d={icon} />{label}</a>
      ))}
    </nav>
  );
}
