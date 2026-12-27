import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const title = "AI Receptionist for clinics";
const description =
  "A portfolio project: an AI that takes appointment bookings for clinics by chat, on the web or WhatsApp.";

export const metadata: Metadata = {
  title: {
    default: title,
    template: "%s · AI Receptionist",
  },
  description,
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "AI Receptionist",
  },
  twitter: { card: "summary", title, description },
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
