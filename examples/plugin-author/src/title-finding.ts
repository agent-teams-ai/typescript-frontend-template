/** The owner contract measures JavaScript UTF-16 code units, including surrogate pairs. */
export function titleFinding(title: string, limit: number): string | null {
  const length = title.length;
  return length > limit ? `Title length ${length} exceeds ${limit}` : null;
}
