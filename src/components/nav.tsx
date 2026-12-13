"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileStack,
  ReceiptText,
  ShieldAlert,
  Building2,
  Settings2,
  Compass,
  Sparkles,
  PlayCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/product-demo", label: "Product Demo", icon: PlayCircle },
  { href: "/demo", label: "Guided Demo", icon: Compass },
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/charts", label: "Charts", icon: FileStack },
  { href: "/billing", label: "Billing & Invoices", icon: ReceiptText },
  { href: "/audits", label: "Quality Audits", icon: ShieldAlert },
  { href: "/vendors", label: "Vendor Performance", icon: Building2 },
  { href: "/settings", label: "Stripe Integration", icon: Settings2 },
];

export function Nav({ showIntake = false }: { showIntake?: boolean }) {
  const pathname = usePathname();
  const items = showIntake
    ? [...ITEMS, { href: "/intake", label: "AI Chart Intake", icon: Sparkles }]
    : ITEMS;
  return (
    <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active
                ? "bg-accent-50 text-accent-700 ring-1 ring-accent-200 ring-inset"
                : "text-navy-600 hover:bg-navy-50 hover:text-navy-900",
            )}
          >
            <Icon className="size-4 shrink-0" strokeWidth={2} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
