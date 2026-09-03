import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ATELIER // Tu Armario Inteligente",
  description: "Estilismo personal inteligente y gestión de armario cápsula.",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  applicationName: "ATELIER",
  appleWebApp: {
    capable: true,
    title: "ATELIER",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark bg-black`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `if(typeof window!=="undefined"&&!window.ethereum){window.ethereum={};}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-black text-zinc-100 font-sans selection:bg-zinc-800 selection:text-white">
        {children}
      </body>
    </html>
  );
}
