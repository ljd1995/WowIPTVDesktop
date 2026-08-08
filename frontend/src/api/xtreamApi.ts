import { HttpService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { AuthError, NetworkError, toWowError } from "../errors";
import { useSettingsStore } from "../stores/settingsStore";
import type {
  AuthResponse, EpgEntry, LiveCategory, LiveStream,
  SeriesCategory, SeriesInfo, SeriesItem, Source,
  VodCategory, VodInfo, VodStream,
} from "../types";
import { baseUrl } from "./streamUrl";

export class XtreamApi {
  private source: Source;
  constructor(source: Source) {
    this.source = source;
  }

  private async get<T>(action: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
    const { username, password } = this.source;
    const query: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) query[k] = String(v);
    }
    const settingsStore = useSettingsStore();
    const res = await HttpService.HttpRequest(
      `${baseUrl(this.source)}player_api.php`,
      { username, password, action, ...query },
      30000,
      "GET",
      settingsStore.globalUserAgent
    ).catch((e: unknown) => {
      throw new NetworkError(e instanceof Error ? e.message : String(e));
    });
    if (!res.ok) {
      if (res.status === 401) throw new AuthError("Authentication failed");
      throw new NetworkError(`HTTP ${res.status}`);
    }
    try {
      return JSON.parse(res.body) as T;
    } catch {
      throw new NetworkError("Invalid JSON response");
    }
  }

  async authenticate(): Promise<AuthResponse> {
    try {
      const res = await this.get<{
        user_info?: Record<string, unknown>;
        server_info?: Record<string, unknown>;
      }>("", {});
      return {
        userInfo: res.user_info ? mapUserInfo(res.user_info) : undefined,
        serverInfo: res.server_info
          ? {
              url: String(res.server_info.url ?? ""),
              port: String(res.server_info.port ?? ""),
              httpsPort: String(res.server_info.https_port ?? ""),
            }
          : undefined,
      };
    } catch (e) {
      const w = toWowError(e);
      throw w.code === "network" ? new AuthError("Failed to reach server: " + w.message) : w;
    }
  }

  async getLiveCategories(): Promise<LiveCategory[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_live_categories");
    return rows.map(mapCategory);
  }

  async getLiveStreams(categoryId?: string): Promise<LiveStream[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_live_streams", { category_id: categoryId });
    return rows.map(mapLiveStream);
  }

  async getShortEpg(streamId: number, limit = 4): Promise<{ epg_listings?: EpgEntry[] }> {
    const res = await this.get<{ epg_listings?: Array<Record<string, unknown>> }>("get_short_epg", {
      stream_id: streamId, limit,
    });
    return { epg_listings: res.epg_listings?.map(mapEpg) };
  }

  async getSimpleDataTable(): Promise<Record<string, EpgEntry[]>> {
    const table = await this.get<Record<string, Array<Record<string, unknown>>>>("get_simple_data_table");
    const out: Record<string, EpgEntry[]> = {};
    for (const [k, v] of Object.entries(table)) out[k] = v.map(mapEpg);
    return out;
  }

  async getVodCategories(): Promise<VodCategory[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_vod_categories");
    return rows.map(mapCategory);
  }

  async getVodStreams(categoryId?: string): Promise<VodStream[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_vod_streams", { category_id: categoryId });
    return rows.map(mapVodStream);
  }

  async getVodInfo(vodId: number): Promise<VodInfo> {
    const raw = await this.get<Record<string, unknown>>("get_vod_info", { vod_id: vodId });
    return mapVodInfo(raw);
  }

  async getSeriesCategories(): Promise<SeriesCategory[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_series_categories");
    return rows.map(mapCategory);
  }

  async getSeries(categoryId?: string): Promise<SeriesItem[]> {
    const rows = await this.get<Array<Record<string, unknown>>>("get_series", { category_id: categoryId });
    return rows.map(mapSeriesItem);
  }

  async getSeriesInfo(seriesId: number): Promise<SeriesInfo> {
    const raw = await this.get<Record<string, unknown>>("get_series_info", { series_id: seriesId });
    return mapSeriesInfo(raw);
  }
}

const s = (v: unknown) => (v == null ? undefined : String(v));
const n = (v: unknown) => {
  if (v == null) return undefined;
  const num = Number(v);
  return Number.isNaN(num) ? undefined : num;
};

function mapCategory(raw: Record<string, unknown>): LiveCategory {
  return {
    categoryId: s(raw.category_id) ?? "",
    categoryName: s(raw.category_name) ?? "",
    parentId: n(raw.parent_id) ?? 0,
  };
}

function mapLiveStream(raw: Record<string, unknown>): LiveStream {
  return {
    num: n(raw.num),
    name: s(raw.name) ?? "",
    streamType: s(raw.stream_type),
    streamId: n(raw.stream_id) ?? 0,
    streamIcon: s(raw.stream_icon),
    epgChannelId: s(raw.epg_channel_id),
    categoryId: s(raw.category_id),
    tvArchive: n(raw.tv_archive),
    tvArchiveDuration: n(raw.tv_archive_duration),
    added: s(raw.added),
  };
}

function mapVodStream(raw: Record<string, unknown>): VodStream {
  return {
    num: n(raw.num),
    name: s(raw.name) ?? "",
    streamType: s(raw.stream_type),
    streamId: n(raw.stream_id) ?? 0,
    streamIcon: s(raw.stream_icon),
    rating: s(raw.rating),
    categoryId: s(raw.category_id),
    containerExtension: s(raw.container_extension),
    added: s(raw.added),
  };
}

function mapSeriesItem(raw: Record<string, unknown>): SeriesItem {
  return {
    seriesId: n(raw.series_id) ?? 0,
    name: s(raw.name) ?? "",
    cover: s(raw.cover),
    plot: s(raw.plot),
    cast: s(raw.cast),
    director: s(raw.director),
    genre: s(raw.genre),
    releaseDate: s(raw.release_date) ?? s(raw.releaseDate),
    rating: s(raw.rating),
    categoryId: s(raw.category_id),
    added: s(raw.last_modified ?? raw.added),
  };
}

function mapVodInfo(raw: Record<string, unknown>): VodInfo {
  const info = (raw.info ?? {}) as Record<string, unknown>;
  const movieData = (raw.movie_data ?? {}) as Record<string, unknown>;
  return {
    info: {
      name: s(info.name),
      movieImage: s(info.movie_image),
      backdropPath: Array.isArray(info.backdrop_path) ? (info.backdrop_path as string[]) : undefined,
      genre: s(info.genre),
      plot: s(info.plot),
      cast: s(info.cast),
      rating: s(info.rating),
      director: s(info.director),
      releasedate: s(info.releasedate),
      durationSecs: s(info.duration_secs),
    },
    movieData: {
      streamId: n(movieData.stream_id),
      name: s(movieData.name),
      categoryId: s(movieData.category_id),
      containerExtension: s(movieData.container_extension),
    },
  };
}

function mapSeriesInfo(raw: Record<string, unknown>): SeriesInfo {
  const rawSeasons = Array.isArray(raw.seasons) ? (raw.seasons as Array<Record<string, unknown>>) : [];
  const rawInfo = (raw.info ?? {}) as Record<string, unknown>;
  const rawEpisodes = (raw.episodes ?? {}) as Record<string, Array<Record<string, unknown>>>;
  const episodes: SeriesInfo["episodes"] = {};
  for (const [seasonNum, eps] of Object.entries(rawEpisodes)) {
    episodes[Number(seasonNum)] = eps.map((e) => ({
      id: s(e.id) ?? "",
      episodeNum: s(e.episode_num),
      title: s(e.title),
      containerExtension: s(e.container_extension),
      season: n(e.season),
    }));
  }
  return {
    seasons: rawSeasons.map((rs) => ({
      id: n(rs.id),
      seasonNumber: n(rs.season_number) ?? 0,
      name: s(rs.name),
      episodeCount: n(rs.episode_count),
    })),
    episodes,
    info: {
      seriesId: n(rawInfo.series_id) ?? n(rawInfo.id) ?? 0,
      name: s(rawInfo.name) ?? "",
      cover: s(rawInfo.cover),
      plot: s(rawInfo.plot),
      cast: s(rawInfo.cast),
      director: s(rawInfo.director),
      genre: s(rawInfo.genre),
      releaseDate: s(rawInfo.release_date) ?? s(rawInfo.releaseDate),
      rating: s(rawInfo.rating),
      categoryId: s(rawInfo.category_id),
    },
  };
}

function mapEpg(raw: Record<string, unknown>): EpgEntry {
  return {
    id: s(raw.id),
    epgId: s(raw.epg_id),
    title: s(raw.title),
    lang: s(raw.lang),
    start: s(raw.start),
    end: s(raw.end),
    description: s(raw.description),
    channelId: s(raw.channel_id),
    startTimestamp: n(raw.start_timestamp),
    stopTimestamp: n(raw.stop_timestamp),
    nowPlaying: n(raw.now_playing),
    hasArchive: n(raw.has_archive),
  };
}

function mapUserInfo(raw: Record<string, unknown>): import("../types").UserInfo {
  return {
    username: s(raw.username),
    expDate: s(raw.exp_date),
    maxConnections: s(raw.max_connections),
    activeCons: s(raw.active_cons),
    createdAt: s(raw.created_at),
    allowedOutputFormats: Array.isArray(raw.allowed_output_formats)
      ? (raw.allowed_output_formats as string[])
      : undefined,
    message: s(raw.message),
    auth: typeof raw.auth === "number" ? raw.auth : raw.auth != null ? Number(raw.auth) : undefined,
    status: s(raw.status),
  };
}
