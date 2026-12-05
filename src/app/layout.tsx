import type { Metadata, Viewport } from "next";
import { DM_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import "./upload-fields.css";
import "./profile-themes-v2.css";
import "./club-email.css";
import "./rating-colors.css";
import "./sheet-bonus-reviews.css";
import "./club-layout.css";
import "./artwork-atmosphere.css";
import "./dol-cursor.css";
import { SiteShell } from "@/components/site-shell";

const display = Space_Grotesk({ variable: "--font-display", subsets: ["latin"] });
const mono = DM_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });
export const metadata: Metadata = { title: "DOL ZIKLUB — Archives musicales", description: "Le club privé où l’on impose des albums et où l’on rend des comptes.", metadataBase: new URL("https://dolziklub.vercel.app"), applicationName: "DOL ZIKLUB", appleWebApp: { capable: true, title: "DOL ZIKLUB", statusBarStyle: "default" } };
export const viewport: Viewport = { themeColor: "#f5f1e8", colorScheme: "light" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="fr" className={`${display.variable} ${mono.variable}`}><body><SiteShell>{children}</SiteShell></body></html>; }
