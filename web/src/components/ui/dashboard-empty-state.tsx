import * as React from "react";
import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

/**
 * The dashboards' empty state — now a thin adapter over {@link EmptyState}.
 *
 * ## Why this is a delegate rather than a component
 *
 * It had its own drawing, and that drawing was three separate departures from the survey
 * direction: a **dashed** border where every other edge in the app is a hairline rule, a
 * `bg-muted/20` wash behind it, and a **`rounded-full` disc filled with a hardcoded
 * `#2E5D9F` at 10 % opacity**. The tint-behind-an-outline is the exact shape Bench rejected on
 * the status badge — *"the outline of the box is like a line and inside is lighter color of the
 * outline"* — and the raw hex is against the standing rule to prefer tokens over literal colours.
 *
 * Nine call sites use this, so the API (`title` / `description` / `icon`) is kept exactly as it
 * was and every one of them is untouched. Only the mark changed: a stroked glyph in a square
 * hairline tile, the same object every other empty panel now draws.
 *
 * **Prefer importing `EmptyState` directly in new code.** This exists so the nine existing
 * callers did not all have to be edited in one pass; it is not a second vocabulary.
 */
export function DashboardEmptyState({
  title,
  description,
  icon: Icon = Inbox,
  className = "",
}: {
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  return <EmptyState icon={Icon} title={title} hint={description} className={className} />;
}
