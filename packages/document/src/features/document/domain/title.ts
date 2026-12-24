export function normalizeTitle(title: string): string | undefined {
  const normalized = title.trim();
  return normalized.length > 0 && normalized.length <= 120 ? normalized : undefined;
}
