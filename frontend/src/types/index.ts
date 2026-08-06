export type SourceType = "xtream" | "m3u";

export interface Source {
  id: number;
  name: string;
  serverUrl: string;
  username: string;
  password: string;
  type: SourceType;
  isActive: boolean;
  m3uContent?: string;
  tvgUrl?: string;
  epgUpdatedAt?: number;
}

export interface LiveCategory {
  categoryId: string;
  categoryName: string;
  parentId: number;
}

export interface LiveStream {
  num?: number;
  name: string;
  streamType?: string;
  streamId: number;
  streamIcon?: string;
  epgChannelId?: string;
  categoryId?: string;
  tvArchive?: number;
  tvArchiveDuration?: number;
  m3uUrl?: string;
  added?: string;
}

export interface VodCategory {
  categoryId: string;
  categoryName: string;
  parentId: number;
}

export interface VodStream {
  num?: number;
  name: string;
  streamType?: string;
  streamId: number;
  streamIcon?: string;
  rating?: string;
  categoryId?: string;
  containerExtension?: string;
  added?: string;
}

export interface VodInfo {
  info?: {
    name?: string;
    movieImage?: string;
    backdropPath?: string[];
    genre?: string;
    plot?: string;
    cast?: string;
    rating?: string;
    director?: string;
    releasedate?: string;
    durationSecs?: string;
  };
  movieData?: {
    streamId?: number;
    name?: string;
    categoryId?: string;
    containerExtension?: string;
  };
}

export interface SeriesCategory {
  categoryId: string;
  categoryName: string;
  parentId: number;
}

export interface SeriesItem {
  seriesId: number;
  name: string;
  cover?: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  releaseDate?: string;
  rating?: string;
  categoryId?: string;
  added?: string;
}

export interface Episode {
  id: string;
  episodeNum?: string;
  title?: string;
  containerExtension?: string;
  season?: number;
}

export interface Season {
  id?: number;
  seasonNumber: number;
  name?: string;
  episodeCount?: number;
}

export interface SeriesInfo {
  seasons: Season[];
  episodes: Record<number, Episode[]>;
  info: SeriesItem;
}

export interface EpgEntry {
  id?: string;
  epgId?: string;
  title?: string;
  lang?: string;
  start?: string;
  end?: string;
  description?: string;
  channelId?: string;
  startTimestamp?: number;
  stopTimestamp?: number;
  nowPlaying?: number;
  hasArchive?: number;
}

export interface UserInfo {
  username?: string;
  expDate?: string;
  maxConnections?: string;
  activeCons?: string;
  createdAt?: string;
  allowedOutputFormats?: string[];
  message?: string;
  auth?: number;
  status?: string;
}

export interface AuthResponse {
  userInfo?: UserInfo;
  serverInfo?: { url?: string; port?: string; httpsPort?: string };
}

export type StreamType = "live" | "vod" | "series";

export interface WatchProgress {
  contentId: string;
  sourceId: number;
  contentType: StreamType;
  name: string;
  icon?: string;
  position: number;
  duration: number;
  lastWatched: number;
}

export interface FavoriteStream {
  streamId: number;
  sourceId: number;
  name: string;
  iconUrl?: string;
  categoryId?: number;
}

export interface FavoriteVod {
  vodId: number;
  sourceId: number;
  name: string;
  iconUrl?: string;
  categoryId?: number;
}

export interface FavoriteSeries {
  seriesId: number;
  sourceId: number;
  name: string;
  coverUrl?: string;
  categoryId?: number;
}

export interface M3uChannel {
  name: string;
  logo?: string;
  groupTitle?: string;
  tvgId?: string;
  url: string;
}
