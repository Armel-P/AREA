export interface UserInfo {
  id: string;
  admin_level: boolean;
  mail: string;
  name: string;
}

export interface UserSummary extends UserInfo {
  active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  user: UserInfo;
}

export interface WidgetInstance {
  uid: string;
  service: string;
  widgetId: string;
  params: Record<string, string | number>;
  refreshSecs: number;
  locked: boolean;
  x?: number;
  y?: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
}

export interface ParamOption {
  value: string | number;
  label: string;
}

export interface ParamDefinition {
  name: string;
  type: 'string' | 'number' | 'integer';
  optional: boolean;
  enum?: ParamOption[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

export interface WidgetDefinition {
  id: string;
  name: string;
  description: string;
  params: ParamDefinition[];
}

export interface ServiceDefinition {
  name: string;
  label: string;
  auth: 'none' | 'oauth2';
  widgets: WidgetDefinition[];
}

export interface WidgetEntry {
  service: string;
  id: string;
  w: number;
  h: number;
  minW: number;
  minH: number;
  defaultRefreshSecs: number;
}

export interface WeatherPlace {
  name: string;
  country: string | null;
  latitude: number;
  longitude: number;
}

export interface CurrentWeather {
  place: WeatherPlace;
  temperature: number;
  feels_like: number;
  wind_kmh: number;
  weather_code: number;
  units: 'celsius' | 'fahrenheit';
}

export interface ForecastDay {
  date: string;
  weather_code: number;
  temp_max: number;
  temp_min: number;
  precipitation_mm: number;
}

export interface DailyForecast {
  place: WeatherPlace;
  units: 'celsius' | 'fahrenheit';
  days: ForecastDay[];
}

export interface SoundCloudTrack {
  id: number | string;
  title: string;
  artist: string | null;
  duration_ms: number | null;
  artwork_url: string | null;
  permalink_url: string | null;
}

export interface SoundCloudPlaylistData {
  playlist: {
    id: number | string;
    title: string;
    artwork_url: string | null;
    permalink_url: string | null;
    embed_url: string;
  };
  tracks: SoundCloudTrack[];
}
