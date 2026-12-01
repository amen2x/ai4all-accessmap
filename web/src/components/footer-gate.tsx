"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Full-screen map apps carry their own attribution and disclaimer; the site footer would only make the page scroll. */
const APP_ROUTES = ["/explore", "/journey"];

export function FooterGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  return APP_ROUTES.some((r) => path === r || path.startsWith(`${r}/`)) ? null : <>{children}</>;
}
