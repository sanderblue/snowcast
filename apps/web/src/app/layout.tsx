import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import Analytics from "@/components/Analytics";
import TabBar from "@/components/TabBar";
import "./globals.css";

const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const head = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-head" });

export const metadata: Metadata = {
  title: "Snowgun · Snowmaking forecast",
  description: "Is it cold enough to make snow? Live wet-bulb conditions, a 7-day snowmaking forecast and last year's snowmaking days for any town.",
  // Safari on iPhone shows Apple's own "Get the app" banner above the page.
  itunes: { appId: "6849682715" },
  // Opens full-screen, like an app, when added to an iPhone home screen.
  appleWebApp: { capable: true, title: "Snowgun", statusBarStyle: "black" },
};

// viewport-fit=cover lets the page run under the iPhone notch; the CSS pads with the safe-area insets.
export const viewport: Viewport = { themeColor: "#08172e", colorScheme: "dark", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      <body>
        {children}
        <TabBar />
        <Analytics />
      </body>
    </html>
  );
}
