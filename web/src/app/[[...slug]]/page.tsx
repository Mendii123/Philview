import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getRouteInfo } from "@/lib/appRoutes";
import { pageTitle } from "@/lib/pageTitles";

/**
 * The single catch-all route. It is a SERVER component only so it can title each URL:
 * `layout.tsx`'s static `metadata` gave every page the same <title>, and setting
 * `document.title` from the client loses to Next's own head management, which re-renders the
 * metadata title after hydration. `AppShell` itself is `'use client'`, so nothing below this file
 * changes rendering mode.
 */
type RouteParams = { params: Promise<{ slug?: string[] }> };

const routeFor = async (params: RouteParams["params"]) => {
  const { slug } = await params;
  return getRouteInfo(`/${(slug ?? []).join("/")}`);
};

export async function generateMetadata({ params }: RouteParams): Promise<Metadata> {
  return { title: pageTitle(await routeFor(params)) };
}

/**
 * An unknown URL answers with a real 404 status (a 200 told crawlers every mistyped URL was a
 * page). `notFound()` renders `src/app/not-found.tsx`, which is the same `AppShell` -- it reads the
 * path itself and draws `NotFoundPage`, so the visitor sees exactly what they did before.
 */
export default async function RoutedPage({ params }: RouteParams) {
  if ((await routeFor(params)).scope === "unknown") notFound();
  return <AppShell />;
}
