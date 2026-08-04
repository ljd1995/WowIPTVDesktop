import { getMovieCredits, profileUrl, searchMovie, searchPerson } from "../api/tmdbApi";

const CACHE_KEY = "wowiptv_tmdb_people";
const memoryCache = new Map<string, string | null>();

function loadPersisted(): Map<string, string | null> {
  if (memoryCache.size > 0) return memoryCache;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const obj = JSON.parse(raw) as Record<string, string | null>;
      for (const [k, v] of Object.entries(obj)) memoryCache.set(k, v);
    }
  } catch {
    /* ignore */
  }
  return memoryCache;
}

function persist() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(memoryCache)));
  } catch {
    /* ignore */
  }
}

export function useTmdb() {
  async function fetchPeopleImages(
    title: string | undefined,
    releaseDate: string | undefined,
    names: string[],
    apiKey: string
  ): Promise<Map<string, string>> {
    const cleaned = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    if (cleaned.length === 0 || !apiKey.trim()) return new Map();

    const cache = loadPersisted();
    const result = new Map<string, string>();
    const missing: string[] = [];
    for (const name of cleaned) {
      const cached = cache.get(name);
      if (cached !== undefined) {
        if (cached) result.set(name, cached);
      } else {
        missing.push(name);
      }
    }
    if (missing.length === 0) return result;

    let creditsByName = new Map<string, string>();
    if (title) {
      try {
        const movies = await searchMovie(title, apiKey);
        const year = releaseDate?.slice(0, 4);
        const movie = movies.find((m) => m.release_date?.slice(0, 4) === year) ?? movies[0];
        if (movie) {
          const credits = await getMovieCredits(movie.id, apiKey);
          creditsByName = new Map(
            credits
              .filter((c) => c.name && c.profile_path)
              .map((c) => [c.name!.trim(), profileUrl(c.profile_path)!])
          );
        }
      } catch {
        /* 单次失败忽略 */
      }
    }

    for (const name of missing) {
      let url: string | null = creditsByName.get(name) ?? null;
      if (!url) {
        try {
          const people = await searchPerson(name, apiKey);
          url = profileUrl(people[0]?.profile_path) ?? null;
        } catch {
          url = null;
        }
      }
      cache.set(name, url);
      if (url) result.set(name, url);
    }
    persist();
    return result;
  }

  return { fetchPeopleImages };
}
