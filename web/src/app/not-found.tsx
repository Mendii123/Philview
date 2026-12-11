import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { pageTitle } from "@/lib/pageTitles";

/**
 * Every unmatched URL -- thrown by the catch-all's `notFound()` -- lands here with a 404 status.
 * It renders the ordinary `AppShell`, which sees an unknown route in `usePathname()` and draws
 * `NotFoundPage` inside the normal header and footer, signed in or not.
 */
export const metadata: Metadata = {
  title: pageTitle({ scope: "unknown", page: "home" }),
};

export default function NotFound() {
  return <AppShell />;
}
