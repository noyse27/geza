import { isJellyfinId, normalizeJellyfinId } from './jellyfin-ids';

export type JellyfinWebhookEvent = {
  event: 'PlaybackStop' | 'UserDataSaved';
  userId: string;
  itemId: string;
  itemType: 'Movie' | 'Episode';
  /** A manual "mark as watched" in Jellyfin, as opposed to a finished playback. */
  manual: boolean;
};
export type JellyfinWebhookDecision =
  { action: 'process'; event: JellyfinWebhookEvent } | { action: 'ignore'; reason: string };

// Handlebars renders C# booleans as "True"/"False" strings; accept both that and real booleans.
const truthy = (value: unknown) => value === true || String(value).trim().toLowerCase() === 'true';

/**
 * Decides which Jellyfin webhook notifications become viewings. Only finished playbacks and
 * explicit "mark as played" actions count: UserDataSaved is also sent for playback progress.
 */
export function parseJellyfinWebhook(raw: unknown): JellyfinWebhookDecision {
  if (!raw || typeof raw !== 'object') return { action: 'ignore', reason: 'Payload ist kein Objekt' };
  const body = raw as Record<string, unknown>;
  const type = String(body.NotificationType ?? '');
  if (type !== 'PlaybackStop' && type !== 'UserDataSaved')
    return { action: 'ignore', reason: 'Ereignis wird nicht verarbeitet' };
  const itemType = String(body.ItemType ?? '');
  if (itemType !== 'Movie' && itemType !== 'Episode')
    return { action: 'ignore', reason: 'Nur Filme und Episoden werden verarbeitet' };
  const userId = normalizeJellyfinId(body.UserId);
  const itemId = normalizeJellyfinId(body.ItemId);
  if (!isJellyfinId(userId) || !isJellyfinId(itemId))
    return { action: 'ignore', reason: 'Benutzer-ID oder Item-ID fehlt' };
  if (type === 'PlaybackStop') {
    if (!truthy(body.PlayedToCompletion))
      return { action: 'ignore', reason: 'Wiedergabe wurde nicht bis zum Ende gesehen' };
    return { action: 'process', event: { event: type, userId, itemId, itemType, manual: false } };
  }
  if (String(body.SaveReason ?? '') !== 'TogglePlayed' || !truthy(body.Played))
    return { action: 'ignore', reason: 'Keine Markierung als gesehen' };
  return { action: 'process', event: { event: type, userId, itemId, itemType, manual: true } };
}

/** Template for the Generic Destination of jellyfin-plugin-webhook (kept free of free-text fields). */
export const JELLYFIN_WEBHOOK_TEMPLATE = `{
  "NotificationType": "{{NotificationType}}",
  "UserId": "{{UserId}}",
  "ItemId": "{{ItemId}}",
  "ItemType": "{{ItemType}}",
  "PlayedToCompletion": "{{PlayedToCompletion}}",
  "Played": "{{Played}}",
  "SaveReason": "{{SaveReason}}"
}`;
