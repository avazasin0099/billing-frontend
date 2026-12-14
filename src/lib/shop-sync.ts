import { api } from '@/services/api-client';
import { getShopCacheVersion, saveCachedShop, shopCacheWarning } from '@/lib/session';
import { toast } from '@/components/ui/toast';

const IMAGE_KEYS = ['invoiceLogo', 'invoiceStamp', 'invoiceSignature'] as const;
/** Remembers which "not stored on this device" warning was last shown. */
const WARNED_KEY = 'billpro_shop_cache_warned';

/** The shop already refreshed in this app session (per shop, so switching shops refreshes again). */
let refreshedShopId: string | null = null;
/** After a failed refresh, wait before trying again (doubling up to 5 minutes). */
let failures = 0;
let retryAfter = 0;
/** One pending retry at a time: bills need the images, so do not wait for the next page. */
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleRetry = (delay: number) => {
  if (typeof window === 'undefined') return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void refreshCachedShop();
  }, Math.max(0, delay));
};
// Back online: try at once (the attempt made while offline was skipped).
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    retryAfter = 0;
    void refreshCachedShop();
  });
}

/**
 * Call after signing in: sign-in responses leave out the bill images (logo, stamp, signature),
 * so the next page load must fetch the shop again even if it was refreshed earlier.
 */
export function refreshCachedShopAfterSignIn(): void {
  refreshedShopId = null;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  failures = 0;
  retryAfter = 0;
}

const tryGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Deep equality that ignores key order (the server and the cache may order keys differently). */
const sameValue = (a: any, b: any): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  return keysA.length === keysB.length && keysA.every((k) => sameValue(a[k], b[k]));
};

/**
 * Re-reads the shop from the server once per app session, so changes saved on another device
 * (a new signature or stamp, terms, printer settings) reach bills printed on this one without
 * signing in again. Quietly does nothing when offline.
 */
export async function refreshCachedShop(): Promise<void> {
  const shopId = tryGet('billpro_shop_id');
  // Signed out: nothing to refresh (the request would only fail).
  if (!shopId || !tryGet('billpro_token') || refreshedShopId === shopId || Date.now() < retryAfter) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  refreshedShopId = shopId;
  const versionAtStart = getShopCacheVersion();
  let shop: any;
  try {
    shop = await api.get('/staff/settings');
  } catch (err: any) {
    // A refusal (4xx, e.g. no longer a member of this shop) will not change by retrying.
    const status: number | undefined = err?.status;
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) return;
    // Try again later, not on every page: the answer can be large (it holds the images).
    refreshedShopId = null;
    failures++;
    const delay = Math.min(5 * 60_000, 15_000 * 2 ** (failures - 1));
    retryAfter = Date.now() + delay;
    scheduleRetry(delay);
    return;
  }
  failures = 0;
  // From here on nothing throws: storage problems are handled where they happen.
  {
    // The device may have switched shop meanwhile: try again for the new one.
    if (!shop?.id || shop.id !== tryGet('billpro_shop_id')) {
      refreshedShopId = null;
      scheduleRetry(1_000);
      return;
    }
    // The cached shop changed meanwhile (a Settings save, or room made for a token refresh):
    // this answer may be older, so drop it and fetch again shortly.
    if (getShopCacheVersion() !== versionAtStart) {
      refreshedShopId = null;
      scheduleRetry(2_000);
      return;
    }

    let cached: any = {};
    try {
      cached = JSON.parse(tryGet('billpro_shop') || '{}');
    } catch {
      /* corrupt: replaced below */
    }
    const next = { ...cached, ...shop };
    if (sameValue(next, cached)) return; // nothing changed

    const result = saveCachedShop(next);

    // What from the server could not be stored here: images (bills print without them) or,
    // in the essentials-only copy, other details.
    let stored: any = {};
    try {
      stored = JSON.parse(tryGet('billpro_shop') || '{}');
    } catch {
      /* nothing stored */
    }
    const missing: string[] = IMAGE_KEYS.filter((key) => !!next.settings?.[key] && stored?.settings?.[key] !== next.settings[key]);
    if (result === 'saved-basic' || result === 'not-saved') missing.push(result);

    // Warn once per problem: with storage staying full, the same warning on every start would
    // only be noise. The marker is cleared once everything fits again.
    const marker = `${shop.id}:${missing.join(',')}`;
    if (!missing.length) {
      try {
        localStorage.removeItem(WARNED_KEY);
      } catch {
        /* ignore */
      }
    } else if (tryGet(WARNED_KEY) !== marker) {
      const warning = shopCacheWarning(result === 'saved' ? 'saved-without-images' : result);
      if (warning) toast.warning(warning.title, warning.description);
      try {
        localStorage.setItem(WARNED_KEY, marker);
      } catch {
        /* storage full: may warn again next time */
      }
    }
  }
}
