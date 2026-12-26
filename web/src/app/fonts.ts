import localFont from "next/font/local";

// Self-hosted latin subsets (SIL OFL 1.1, licenses alongside the files): no request leaves the app.
export const literata = localFont({
  src: "./fonts/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-literata",
  adjustFontFallback: "Times New Roman",
});

export const figtree = localFont({
  src: "./fonts/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  display: "swap",
  variable: "--font-figtree",
  adjustFontFallback: "Arial",
});
