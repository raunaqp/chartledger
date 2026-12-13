import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Nav } from "@/components/nav";
import { intakeEnabled } from "@/lib/intake-flag";
import { SetupBanner } from "@/components/setup-banner";
import { CUSTOMER_NAME } from "@/lib/pricing";
import { Activity } from "lucide-react";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ChartLedger — outcome-based billing for outsourced medical coding",
  description:
    "Every chart has a price. Every quality failure has a credit. Chart-level, outcome-based billing and automatic financial correction for cross-border medical coding.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full`}>
      <body className="min-h-full">
        <header className="sticky top-0 z-30 border-b border-navy-200/70 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-5 py-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-navy-900 text-white">
                <Activity className="size-4" strokeWidth={2.4} />
              </span>
              <span className="leading-tight">
                <span className="block text-[15px] font-semibold tracking-tight text-navy-950">
                  ChartLedger
                </span>
                <span className="block text-[11px] text-navy-500">
                  Every chart has a price. Every quality failure has a credit.
                </span>
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-right text-[11px] leading-tight text-navy-500 sm:block">
                <span className="block font-semibold text-navy-800">{CUSTOMER_NAME}</span>
                <span className="block">Philadelphia, PA · billed in USD</span>
              </span>
              <span className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200 ring-inset">
                STRIPE TEST MODE
              </span>
            </div>
          </div>
        </header>

        <SetupBanner />

        <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-3 py-5 lg:flex-row lg:px-5">
          <aside className="lg:w-60 lg:shrink-0">
            <div className="lg:sticky lg:top-20">
              <Nav showIntake={intakeEnabled()} />
              <div className="mt-5 hidden rounded-xl border border-navy-200/70 bg-white p-4 lg:block">
                <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                  Delivery
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-navy-600">
                  Coding delivered by India-based vendor partners in Bengaluru,
                  Hyderabad and Chennai. Invoiced to the US buyer in USD, priced
                  per chart by coding outcome.
                </p>
              </div>
            </div>
          </aside>
          <main className="min-w-0 flex-1 pb-16">{children}</main>
        </div>
      </body>
    </html>
  );
}
