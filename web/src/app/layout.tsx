import type { Metadata } from "next";
import "./globals.css";
import { figtree, literata } from "./fonts";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { SessionGuard } from "@/features/auth/components/session-guard";
import { UmamiAnalytics } from "@/lib/analytics/umami-analytics";

export const metadata: Metadata = {
  title: "IWrite",
  description: "Book writing workspace",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" data-theme="editorial" className={`${literata.variable} ${figtree.variable}`}>
      <body>
        <UmamiAnalytics />
        <ThemeProvider>
          <QueryProvider>
            <SessionGuard>{children}</SessionGuard>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
