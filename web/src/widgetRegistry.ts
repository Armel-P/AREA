import type { WidgetEntry } from './types';

export const FREE_WIDGETS: WidgetEntry[] = [
  {
    service: 'open_meteo',
    id: 'current',
    w: 4,
    h: 3,
    minW: 2,
    minH: 3,
    defaultRefreshSecs: 600,
  },
  {
    service: 'open_meteo',
    id: 'forecast',
    w: 6,
    h: 3,
    minW: 2,
    minH: 3,
    defaultRefreshSecs: 3600,
  },
];

export const OAUTH_WIDGETS: WidgetEntry[] = [
  {
    service: 'soundcloud',
    id: 'playlist',
    w: 6,
    h: 5,
    minW: 3,
    minH: 4,
    defaultRefreshSecs: 3600,
  },
];

export const ALL_WIDGETS = [...FREE_WIDGETS, ...OAUTH_WIDGETS];
export const FREE_SERVICES = [...new Set(FREE_WIDGETS.map(({ service }) => service))];
export const ALL_SERVICES = [...new Set(ALL_WIDGETS.map(({ service }) => service))];
