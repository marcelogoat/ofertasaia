import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Miracle Belt",
  robots: { index: false, follow: false },
};

// Only the Next.js routes (/admin) use this layout. The storefront is static HTML in /public.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
