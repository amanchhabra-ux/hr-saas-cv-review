import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// One standard typeface across every screen and OS
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "CV Review · Nestki Consulting",
  description: "Upload, view original candidate CVs, review, and notify candidate decisions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
