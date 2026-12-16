// Pure helpers without server dependencies, shared with client components.
export const PROVIDERS = ['imdb', 'tmdb', 'tvdb'] as const;

/** Jellyfin returns IDs without dashes, the webhook plugin renders them with dashes. */
export const normalizeJellyfinId = (value: unknown) =>
  String(value ?? '')
    .replace(/-/g, '')
    .toLowerCase();
export const isJellyfinId = (value: unknown): value is string => /^[0-9a-f]{32}$/.test(String(value));

/** Reduces Jellyfin's provider map (`{Tmdb: '1', Imdb: 'tt1'}`) to Geza's lower-case imdb/tmdb/tvdb keys. */
export function jellyfinProviderIds(raw: Record<string, unknown> | null | undefined) {
  const ids: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw || {})) {
    const provider = key.toLowerCase();
    const text = String(value ?? '').trim();
    if ((PROVIDERS as readonly string[]).includes(provider) && text && text !== '0') ids[provider] = text;
  }
  return ids;
}

/** Removes trailing slashes without a regular expression that backtracks on long runs of '/'. */
export function trimTrailingSlashes(value: string) {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end--;
  return value.slice(0, end);
}
