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
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });
const instrumentSans = Instrument_Sans({ variable: "--font-instrument-sans", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

const appUrl = process.env.NEXT_PUBLIC_APP_URL;

export const metadata: Metadata = {
  ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
  title: {
    default: "TeamFlow — Enterprise multi-agent virtual tech management",
    template: "%s | TeamFlow",
  },
  description:
    "Autonomous software engineering management platform with durable agent workflows, pgvector RAG, and a run history on every ticket.",
  keywords: [
    "AI agents",
    "virtual tech company",
    "agent workflows",
    "pgvector",
    "Kanban",
    "software engineering",
    "autonomous devops",
  ],
  authors: [{ name: "TeamFlow core architecture guild" }],
  openGraph: {
    title: "TeamFlow — Enterprise multi-agent virtual tech management",
    description:
      "Autonomous software engineering management platform with durable agent workflows, pgvector RAG, and a run history on every ticket.",
    ...(appUrl ? { url: appUrl } : {}),
    siteName: "TeamFlow",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TeamFlow — Enterprise multi-agent virtual tech management",
    description:
      "Autonomous software engineering management platform with durable agent workflows, pgvector RAG, and a run history on every ticket.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} ${instrumentSans.variable} ${jetbrainsMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-bg text-ink transition-colors duration-150">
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
