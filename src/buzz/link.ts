import { renderSVG } from 'uqr';

/** Phones cannot reach a host running on localhost, so they always use the public site then. */
const PUBLIC_URL = 'https://survey-showdown-umber.vercel.app/';

function siteUrl() {
  const { hostname, origin, pathname } = window.location;
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return local ? PUBLIC_URL : origin + pathname;
}

export const joinUrl = (room: string) => `${siteUrl()}#buzz=${room}`;
export const tvUrl = (room: string) => `${siteUrl()}#tv=${room}`;

export const joinQr = (room: string) => `data:image/svg+xml,${encodeURIComponent(renderSVG(joinUrl(room), { border: 2 }))}`;
