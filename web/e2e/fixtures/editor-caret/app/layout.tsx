import type { ReactNode } from "react";
import "@/app/globals.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="editorial">
      <body>{children}</body>
    </html>
  );
}
