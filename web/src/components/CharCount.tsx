/** Near a box's limit, says how much is left, so a stopped keyboard or a cut paste is never a mystery. */
export function CharCount({ value, max }: { value: string; max: number }) {
  if (value.length < max * 0.8) return null;
  return (
    <p role="status" className="mt-1 text-right text-xs text-muted-foreground">
      {value.length.toLocaleString('en-US')} / {max.toLocaleString('en-US')}
    </p>
  );
}
