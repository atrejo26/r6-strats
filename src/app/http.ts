// The app's only network requests: to a team strat book the person joined (team-server/), and
// nowhere else. The page's CSP lets it connect only to its own site and *.workers.dev. Requests
// carry no cookies and no referrer, aren't cached, don't follow redirects, and give up after 15 s.
import type { Http } from '../model/team-client';

export const fetchHttp: Http = async req => {
  const headers: Record<string, string> = {};
  if (req.token) headers.Authorization = `Bearer ${req.token}`;
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(req.url, {
    method: req.method, headers, body: req.body === undefined ? undefined : JSON.stringify(req.body),
    credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON: the status says enough */ }
  return { status: res.status, body };
};
