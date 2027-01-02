import type { Metadata } from "next";
import { Archivo, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { QueryProvider } from "@/lib/providers/query-provider";
import { AppClerkProvider } from "@/lib/providers/clerk-provider";
import { ClerkSyncProvider } from "@/lib/providers/clerk-sync";
import { ThemeProvider } from "@/lib/providers/theme-provider";
import { AppToaster } from "@/components/AppToaster";

// The brand chart's three families: headings, everything else, code and figures.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const instrumentSans = Instrument_Sans({ variable: "--font-instrument-sans", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

const appUrl = process.env.NEXT_PUBLIC_APP_URL;

const TITLE = "TeamFlow: one board for people and AI agents";
const DESCRIPTION =
  "Projects, tickets, reviews and releases of a software team in one workspace, shared by people and AI agents.";

export const metadata: Metadata = {
  ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
  title: { default: TITLE, template: "%s | TeamFlow" },
  description: DESCRIPTION,
  keywords: ["AI agents", "Kanban", "tickets", "project management", "software engineering"],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    ...(appUrl ? { url: appUrl } : {}),
    siteName: "TeamFlow",
    locale: "en_US",
    type: "website",
  },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} ${instrumentSans.variable} ${jetbrainsMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-bg text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-red focus:text-on-red focus:rounded-control focus:shadow-float focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-bg font-bold text-sm focus:outline-none"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <AppClerkProvider>
            <AuthProvider>
              <ClerkSyncProvider>
                <QueryProvider>
                  {children}
                </QueryProvider>
              </ClerkSyncProvider>
              <AppToaster />
            </AuthProvider>
          </AppClerkProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
