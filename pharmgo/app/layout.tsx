import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";
import { NotificationsProvider } from "@/components/notifications/notifications-provider";
import { ToastProvider } from "@/components/ui/toast";
import { Shell } from "@/components/layout/shell";
import { env } from "@/lib/env";

const APP_TITLE = "PharmGo — Pharmacy POS, Inventory & Pharmacy Management";
const APP_DESCRIPTION =
  "PharmGo point of sale, barcode inventory, prescription verification, and sales analytics for every pharmacy.";

export const metadata: Metadata = {
  metadataBase: new URL(env.publicUrl),
  title: APP_TITLE,
  description: APP_DESCRIPTION,
  applicationName: "PharmGo",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: ["/favicon.ico"],
  },
  appleWebApp: {
    capable: true,
    title: "PharmGo",
    statusBarStyle: "default",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  openGraph: {
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    siteName: "PharmGo",
    type: "website",
    locale: "en_TZ",
    url: "/",
    images: [
      {
        url: `${env.publicUrl}/icon-512.png`,
        width: 512,
        height: 512,
        alt: "PharmGo app icon",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: [`${env.publicUrl}/icon-512.png`],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#D2E2EC",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-canvas text-foreground">
        <AuthProvider>
          <ToastProvider>
            <NotificationsProvider>
              <Shell title="PharmGo Pharmacy">{children}</Shell>
            </NotificationsProvider>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
