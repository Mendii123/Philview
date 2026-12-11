/**
 * A status mark: a solid square swatch in a semantic hue, then the label in plain foreground ink.
 *
 * This is the SHAPE, with no opinion about which vocabulary is being drawn. `PropertyStatus`
 * resolves property hues through it; `ClientDashboard` draws payment-schedule status through it
 * with its own. That split is deliberate and is the point of extracting it:
 *
 * - **The shape is shared**, so a buyer and a customer read the same kind of mark everywhere, and
 *   the tinted-pill tell cannot come back on one surface while the others stay converted.
 * - **The hues are not**, because property status (available/reserved/sold) and payment-schedule
 *   status (overdue/paid/active) are different domain objects with different vocabularies. Android
 *   keeps `appointmentStatusColor`, `quotationStatusColor` and `propertyStatusColor` separate for
 *   the same reason, and `DEVELOPER_GUIDE.md` fences the payment vocabulary off explicitly. One hue map
 *   serving both would be the four-palette bug in reverse — a *shared* palette where a
 *   per-domain one was needed.
 *
 * See `PropertyStatus` for why the tinted pill went and what `plaque` is for.
 */
export function StatusMark({
  hue,
  label,
  plaque = false,
  className = '',
}: {
  hue: string;
  label: React.ReactNode;
  plaque?: boolean;
  className?: string;
}) {
  const ground = plaque ? 'bg-card border px-2 py-1' : '';
  return (
    <span className={`inline-flex items-center gap-2 text-sm ${ground} ${className}`.trim()}>
      <span
        aria-hidden="true"
        className="inline-block h-2.5 w-2.5 shrink-0"
        style={{ background: hue }}
      />
      <span className="text-foreground">{label}</span>
    </span>
  );
}
