import { ofetch } from "ofetch";

const BASE = "https://api.themoviedb.org/3";

export interface TmdbMovie {
  id: number;
  title?: string;
  release_date?: string;
}
export interface TmdbCredit {
  name?: string;
  profile_path?: string | null;
}
export interface TmdbPerson {
  name?: string;
  profile_path?: string | null;
}

export function profileUrl(path?: string | null): string | undefined {
  return path ? `https://image.tmdb.org/t/p/w185${path}` : undefined;
}

export async function searchMovie(query: string, apiKey: string): Promise<TmdbMovie[]> {
  const res = await ofetch<{ results?: TmdbMovie[] }>(`${BASE}/search/movie`, {
    query: { api_key: apiKey, query },
  });
  return res.results ?? [];
}

export async function getMovieCredits(movieId: number, apiKey: string): Promise<TmdbCredit[]> {
  const res = await ofetch<{ cast?: TmdbCredit[] }>(`${BASE}/movie/${movieId}/credits`, {
    query: { api_key: apiKey },
  });
  return res.cast ?? [];
}

export async function searchPerson(query: string, apiKey: string): Promise<TmdbPerson[]> {
  const res = await ofetch<{ results?: TmdbPerson[] }>(`${BASE}/search/person`, {
    query: { api_key: apiKey, query },
  });
  return res.results ?? [];
}
