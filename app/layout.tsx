import type React from "react"
import type { Metadata } from "next"
import { Analytics } from "@/components/analytics"
import ClientLayout from "./client"
import { Suspense } from "react"

export const metadata: Metadata = {
  title: "Umer Afeef | AI Automation & React Native Developer",
  description:
    "Portfolio of Umer Afeef, an AI automation and React Native developer building GenAI/LLM applications, intelligent workflows, mobile apps, and interactive web projects.",
  keywords: [
    "Umer Afeef",
    "React Native Developer",
    "Mobile App Developer",
    "JavaScript",
    "React Native",
    "Firebase",
    "Unity",
    "C#",
    "Game Development",
  ],
  authors: [{ name: "Umer Afeef" }],
  creator: "Umer Afeef",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "512x512" }],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    title: "Umer Afeef | AI Automation & React Native Developer",
    description:
      "Portfolio of Umer Afeef, an AI automation and React Native developer building GenAI/LLM applications, intelligent workflows, mobile apps, and interactive web projects.",
    siteName: "Umer Afeef Portfolio",
    images: [
      {
        url: "/favicon.png",
        width: 512,
        height: 512,
        alt: "Umer Afeef Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Umer Afeef | AI Automation & React Native Developer",
    description:
      "Portfolio of Umer Afeef, an AI automation and React Native developer building GenAI/LLM applications, intelligent workflows, mobile apps, and interactive web projects.",
    images: ["/favicon.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
  generator: "v0.dev",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <Suspense>
        <ClientLayout>{children}</ClientLayout>
      </Suspense>
      <Analytics />
    </>
  )
}

import "./globals.css"
