import * as webpush from 'web-push';
import type { Ball } from '../shared/types.ts';
import { config } from './config.ts';
import { query, setting } from './db.ts';

let publicKey = '';
export const pushKey = () => publicKey;

export async function initPush() {
  const keys = await setting('vapid', () => webpush.generateVAPIDKeys());
  publicKey = keys.publicKey;
  webpush.setVapidDetails(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `https://${process.env.RAILWAY_PUBLIC_DOMAIN || 'example.com'}`, keys.publicKey, keys.privateKey);
}

/** Only real push services: we send requests to this URL, so it must not be able to point anywhere else. */
export function isPushEndpoint(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port } = new URL(url);
  return protocol === 'https:' && port === '' && /^(fcm\.googleapis\.com|.+\.push\.services\.mozilla\.com|.+\.push\.apple\.com|.+\.notify\.windows\.com)$/.test(hostname);
}

export async function pushWicket(b: Ball) {
  const subs = await query<{ endpoint: string; subscription: webpush.PushSubscription }>(
    'select endpoint, subscription from push_subscriptions where match_id = $1', [b.matchId]);
  if (!subs.length) return;
  const payload = JSON.stringify({
    title: `Wicket: ${b.wicket!.player}`,
    body: `${b.battingTeam} ${b.score.runs}/${b.score.wickets} (${b.score.overs}). ${b.commentary}`,
    url: `/match/${b.matchId}`,
    tag: `wicket-${b.matchId}`,
  });
  for (let i = 0; i < subs.length; i += 50) {
    await Promise.all(subs.slice(i, i + 50).map(({ endpoint, subscription }) =>
      webpush.sendNotification(subscription, payload, { TTL: 60, urgency: 'high', timeout: 5000 }).catch(async (e) => {
        if (e.statusCode === 404 || e.statusCode === 410) await query('delete from push_subscriptions where endpoint = $1', [endpoint]);
        else console.error('push:', e.statusCode ?? e.message);
      })));
  }
}
