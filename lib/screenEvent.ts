/**
 * What a screen view sends to analytics: the route's pattern, never the
 * resolved path or its params. Paths and params carry link tokens (a friend
 * link, a shared moment, an album invite), photo file paths and, from Your
 * day, names and places. Only a short `source` tag passes.
 */
export function screenEvent(
  segments: readonly string[],
  params: Record<string, string | string[] | undefined>
): { name: string; properties: { source?: string } } {
  const parts = segments.filter((s) => !(s.startsWith("(") && s.endsWith(")")));
  const name = "/" + parts.join("/");
  const source = typeof params.source === "string" && /^[a-z0-9_-]{1,40}$/i.test(params.source) ? params.source : undefined;
  return { name, properties: source ? { source } : {} };
}
