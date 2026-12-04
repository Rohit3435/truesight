import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { AccountNav } from "@/components/nav/account-nav";
import { isDevGuestModeEnabled } from "@/lib/dev-guest/config";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TrueSight | See Who They Really Are Before You Trust Them",
  description: "TrueSight uses advanced AI and public data analysis to reveal the truth behind online profiles. Perfect for dating, hiring, and staying safe online.",
  keywords: "AI safety tool, online profile analysis, digital safety, OSINT, identity verification",
  icons: {
    icon: '/favicon.svg',
    apple: '/favicon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <ThemeProvider>
          <AccountNav />
          {isDevGuestModeEnabled() && <div className="fixed bottom-3 left-3 z-[60] rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 shadow">Development Guest Mode · isolated test data</div>}
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
