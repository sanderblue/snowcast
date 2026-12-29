"use client";

import { useEffect } from "react";
import { startAnalytics } from "@/lib/analytics";

/** Starts page and control counting on the website. Shows nothing. */
export default function Analytics() {
  useEffect(() => startAnalytics(), []);
  return null;
}
