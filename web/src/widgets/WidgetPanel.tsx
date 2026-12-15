import { useEffect, useState, type ReactNode } from 'react';
import { apiRequest, errorMessage } from '../api';
import type { CurrentWeather, DailyForecast, SoundCloudPlaylistData, WidgetInstance } from '../types';
import { formatDate, formatDuration, weatherIcon, weatherLabel } from './widgetFormatting';

function WidgetPanel({
  widget,
  freeMode,
  token,
  onModify,
}: {
  widget: WidgetInstance;
  freeMode: boolean;
  token: string | null;
  onModify: () => void;
}) {
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const paramsKey = JSON.stringify(widget.params);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      setLoading(true);
      try {
        const prefix = freeMode ? '/api/widgets/free' : '/api/widgets';
        const result = await apiRequest<unknown>(
          `${prefix}/${encodeURIComponent(widget.service)}/${encodeURIComponent(widget.widgetId)}`,
          {
            method: 'POST',
            body: JSON.stringify(widget.params),
            signal: controller.signal,
          },
          token,
        );
        if (active) {
          setData(result);
          setError('');
        }
      } catch (requestError) {
        if (active && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setError(errorMessage(requestError, 'Unable to load widget.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(load, Math.max(widget.refreshSecs, 5) * 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
      controller?.abort();
    };
  }, [freeMode, paramsKey, token, widget.refreshSecs, widget.service, widget.widgetId]);

  const handle = (title: ReactNode) => (
    <div className="widget-title widget-drag-handle">
      <h2>{title}</h2>
      <button
        type="button"
        className="settings-button"
        aria-label="Modify widget"
        title="Modify widget"
        onClick={onModify}
      >
        ⚙
      </button>
    </div>
  );

  if (widget.service === 'open_meteo' && widget.widgetId === 'current') {
    const weather = data as CurrentWeather | null;
    return (
      <section className="weather-widget">
        {handle('Current weather')}
        {loading && !weather ? (
          <div className="state" role="status">Loading weather...</div>
        ) : error && !weather ? (
          <div className="state error" role="alert">{error}</div>
        ) : weather ? (
          <>
            <div className="weather-main">
              <div className="location">
                <span className="place">
                  {weather.place.name || `${weather.place.latitude}, ${weather.place.longitude}`}
                </span>
                {weather.place.country && <span className="country">{weather.place.country}</span>}
              </div>
              <div className="temperature-row">
                <span className="temperature">{weather.temperature.toFixed(1)}°</span>
                <span className="unit">{weather.units === 'celsius' ? 'C' : 'F'}</span>
              </div>
            </div>
            <div className="weather-details">
              <div className="detail">
                <span className="label">Feels like</span>
                <span className="value">{weather.feels_like.toFixed(1)}°</span>
              </div>
              <div className="detail">
                <span className="label">Wind</span>
                <span className="value">{Math.round(weather.wind_kmh)} km/h</span>
              </div>
            </div>
            {error && <div className="refresh-error" role="alert">{error} Showing the last loaded data.</div>}
          </>
        ) : null}
      </section>
    );
  }

  if (widget.service === 'open_meteo' && widget.widgetId === 'forecast') {
    const forecast = data as DailyForecast | null;
    return (
      <section className="forecast-widget">
        {handle(forecast?.place.name || 'Weather forecast')}
        {loading && !forecast ? (
          <div className="state" role="status">Loading forecast...</div>
        ) : error && !forecast ? (
          <div className="state error" role="alert">{error}</div>
        ) : forecast ? (
          <>
            {forecast.place.country && (
              <span className="country forecast-country">{forecast.place.country}</span>
            )}
            {error && <div className="refresh-error" role="alert">{error} Showing the last loaded forecast.</div>}
            <div className="forecast-grid">
              {forecast.days.map((day) => (
                <div className="forecast-day" key={day.date}>
                  <div className="day-header">
                    <span className="weekday">{formatDate(day.date, 'weekday')}</span>
                    <span className="date">{formatDate(day.date, 'date')}</span>
                  </div>
                  <div className="weather-icon" aria-hidden="true">{weatherIcon(day.weather_code)}</div>
                  <div className="condition">{weatherLabel(day.weather_code)}</div>
                  <div className="temperatures">
                    <span className="temp-max">{day.temp_max.toFixed(1)}°</span>
                    <span className="temp-min">{day.temp_min.toFixed(1)}°</span>
                  </div>
                  <div className="precipitation">
                    <span className="precipitation-icon">💧</span>
                    <span>{day.precipitation_mm.toFixed(1)} mm</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </section>
    );
  }

  if (widget.service === 'soundcloud' && widget.widgetId === 'playlist') {
    const playlist = data as SoundCloudPlaylistData | null;
    const embed = playlist?.playlist.embed_url.startsWith('https://w.soundcloud.com/player/?')
      ? playlist.playlist.embed_url
      : null;
    return (
      <section className="soundcloud-widget">
        <div className="playlist-header widget-drag-handle">
          {playlist?.playlist.artwork_url
            ? <img className="playlist-artwork" src={playlist.playlist.artwork_url} alt={`${playlist.playlist.title} artwork`} />
            : <div className="playlist-artwork artwork-placeholder" aria-hidden="true">♪</div>}
          {playlist ? (
            <div className="playlist-info">
              {playlist.playlist.permalink_url
                ? <a className="playlist-title" href={playlist.playlist.permalink_url} target="_blank" rel="noopener noreferrer">{playlist.playlist.title}</a>
                : <span className="playlist-title">{playlist.playlist.title}</span>}
              <span className="track-count">{playlist.tracks.length} {playlist.tracks.length === 1 ? 'track' : 'tracks'}</span>
            </div>
          ) : <div className="playlist-info"><span className="playlist-title">SoundCloud playlist</span></div>}
          <button type="button" className="settings-button" aria-label="Modify widget" onClick={onModify}>⚙</button>
        </div>
        {loading && !playlist ? (
          <div className="state" role="status">Loading playlist...</div>
        ) : error && !playlist ? (
          <div className="state error" role="alert">{error}</div>
        ) : playlist ? (
          <>
            {embed && (
              <iframe
                className="soundcloud-player"
                src={embed}
                title="SoundCloud playlist player"
                allow="autoplay"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
            {error && <div className="refresh-error" role="alert">{error} Showing the last loaded playlist.</div>}
            {playlist.tracks.length === 0 ? (
              <div className="state">This playlist has no tracks.</div>
            ) : (
              <div className="track-list">
                {playlist.tracks.map((track) => (
                  <div className="track" key={track.id}>
                    {track.artwork_url
                      ? <img className="track-artwork" src={track.artwork_url} alt="" loading="lazy" />
                      : <div className="track-artwork artwork-placeholder" aria-hidden="true">♪</div>}
                    <div className="track-info">
                      {track.permalink_url
                        ? <a className="track-title" href={track.permalink_url} target="_blank" rel="noopener noreferrer" title={track.title}>{track.title}</a>
                        : <span className="track-title" title={track.title}>{track.title}</span>}
                      <span className="track-artist">{track.artist || 'Unknown artist'}</span>
                    </div>
                    <span className="track-duration">{formatDuration(track.duration_ms)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </section>
    );
  }

  return <section className="widget-fallback">This widget is not available in this version.</section>;
}

export { WidgetPanel };