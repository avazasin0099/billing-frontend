import { useEffect, useMemo, useState } from 'react';
import type { Shop, User, UserRole } from '@/types';

const read = <T,>(key: string): T | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const SHOP_IMAGE_KEYS = ['invoiceLogo', 'invoiceStamp', 'invoiceSignature'] as const;

/**
 * How much of the shop could be cached on this device:
 * - saved: everything
 * - saved-without-images: everything but one or more of the signature, stamp and logo
 * - saved-basic: only the essentials (id, name, GSTIN, state, contact details, settings
 *   without images)
 * - not-saved: nothing new (an older copy of the SAME shop is kept, another shop's is removed)
 */
export type ShopCacheResult = 'saved' | 'saved-without-images' | 'saved-basic' | 'not-saved';

/** Images to leave out first when storage is short: the logo is kept longest. */
const IMAGE_DROP_ORDER = ['invoiceSignature', 'invoiceStamp', 'invoiceLogo'] as const;

/** Fields billing and printing cannot do without (state code drives the CGST/SGST vs IGST split). */
const ESSENTIAL_SHOP_KEYS = ['id', 'name', 'gstin', 'stateCode', 'state', 'phone', 'email', 'address', 'ownerName'] as const;

const tryGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const trySet = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const tryRemove = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
};

/**
 * Small copy of the shop's state code ("<shopId>:<stateCode>"), so billing need not parse the
 * (image-heavy) shop. Readers use it only when its shop id is the current one.
 */
export const SHOP_STATE_KEY = 'billpro_shop_state';

/** Bumped on every write of the cached shop (see refreshCachedShop). */
let shopCacheVersion = 0;
export const getShopCacheVersion = () => shopCacheVersion;

/** Fired on window when the cached shop changes, so open pages re-read it. */
export const SHOP_UPDATED_EVENT = 'billpro:shop-updated';

function shopChanged() {
  shopCacheVersion++;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
    window.dispatchEvent(new Event(SHOP_UPDATED_EVENT));
  }
}

// Another tab changed the cached shop: count it as a change here too.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === null || e.key === 'billpro_shop' || e.key === 'billpro_shop_id') shopCacheVersion++;
  });
}

let cachedShopMemo: { version: number; value: any } | null = null;

/**
 * The cached shop, parsed once per change (it can hold large images, and many components
 * read it). Treat the result as read-only.
 */
export function readCachedShop<T = any>(): T | null {
  if (cachedShopMemo && cachedShopMemo.version === shopCacheVersion) return cachedShopMemo.value;
  const value = read<T>('billpro_shop');
  cachedShopMemo = { version: shopCacheVersion, value };
  return value;
}

/**
 * Re-renders when the cached shop changes, in this tab or another one. Use its value as a
 * dependency for anything read from the cached shop.
 */
export function useShopCacheVersion(): number {
  const [version, setVersion] = useState(getShopCacheVersion);
  useEffect(() => {
    const bump = () => setVersion(getShopCacheVersion());
    bump(); // a change between render and this effect is not missed
    // The module-level listener has already counted another tab's change; pick it up.
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'billpro_shop' || e.key === 'billpro_shop_id') bump();
    };
    window.addEventListener(SHOP_UPDATED_EVENT, bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHOP_UPDATED_EVENT, bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return version;
}

/** Writes the cached shop and its state-code key together. */
function writeShop(value: object | string): boolean {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  if (!trySet('billpro_shop', json)) return false;
  let parsed: any;
  try {
    parsed = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    /* corrupt */
  }
  const id = parsed?.id, stateCode = parsed?.stateCode;
  // If the small key cannot be written, remove it: readers then fall back to the full shop.
  if (typeof id !== 'string' || typeof stateCode !== 'string' || !stateCode || !trySet(SHOP_STATE_KEY, `${id}:${stateCode}`)) {
    tryRemove(SHOP_STATE_KEY);
  }
  shopChanged();
  return true;
}

function removeShop() {
  tryRemove('billpro_shop');
  tryRemove(SHOP_STATE_KEY);
  shopChanged();
}

/** Smallest useful copy of a shop: the essentials plus its settings without images. */
function basicShop(shop: any): Record<string, any> {
  const settings = { ...(shop?.settings || {}) };
  for (const key of SHOP_IMAGE_KEYS) delete settings[key];
  const basic: Record<string, any> = { settings };
  for (const key of ESSENTIAL_SHOP_KEYS) if (shop?.[key] !== undefined) basic[key] = shop[key];
  return basic;
}

/**
 * Frees storage for `shopId` without losing what billing needs: another shop's (or corrupt)
 * cached copy is removed, unless `keepOtherShop`; this shop's own copy is shrunk to its
 * essentials (it keeps its state code).
 */
function makeRoomFor(
  shopId: string | undefined,
  { keepOtherShop = false } = {}
): 'nothing-to-free' | 'removed-other-shop' | 'dropped-own-images' {
  const raw = tryGet('billpro_shop');
  if (!raw) return 'nothing-to-free';
  const cached = read<any>('billpro_shop');
  if (!cached || cached.id !== shopId) {
    if (keepOtherShop) return 'nothing-to-free';
    removeShop();
    return 'removed-other-shop';
  }
  // Drop only the images: every other detail of this shop stays.
  const settings = { ...(cached.settings || {}) };
  for (const key of SHOP_IMAGE_KEYS) delete settings[key];
  const small = JSON.stringify({ ...cached, settings });
  if (small.length >= raw.length) return 'nothing-to-free';
  tryRemove('billpro_shop'); // remove first, so the smaller copy is sure to fit
  if (writeShop(small)) return 'dropped-own-images';
  // Could not even write the smaller copy: put the original back rather than lose the shop.
  writeShop(raw);
  return 'nothing-to-free';
}

/**
 * Caches the active shop on this device (used by billing, the top bar and printed bills).
 * Never throws. When the browser's storage is full it keeps as much as fits, dropping the
 * images first (they are the large part).
 */
export function saveCachedShop(shop: any): ShopCacheResult {
  if (typeof window === 'undefined' || !shop) return 'not-saved';

  // The id comes first: every API request is sent for this id. It is tiny; if it does not fit,
  // make room (without losing this shop's own cached details) and try again.
  if (shop.id && tryGet('billpro_shop_id') !== shop.id && !trySet('billpro_shop_id', shop.id)) {
    makeRoomFor(shop.id);
    if (!trySet('billpro_shop_id', shop.id)) return 'not-saved'; // storage unusable
  }

  // Another shop's cached copy is replaced anyway: free its room (it may hold large images)
  // before trying to fit this one.
  if (read<any>('billpro_shop')?.id !== shop.id) removeShop();

  if (writeShop(shop)) return 'saved';

  // Leave images out one at a time (signature, then stamp, then logo) until it fits.
  const settings = { ...(shop.settings || {}) };
  for (const key of IMAGE_DROP_ORDER) {
    if (!settings[key]) continue;
    delete settings[key];
    if (writeShop({ ...shop, settings })) return 'saved-without-images';
  }

  // Essentials only. The settings (printer width, negative stock, ...) are tiny without images.
  if (writeShop(basicShop(shop))) return 'saved-basic';

  // Nothing fits. An older copy of the same shop is still right for billing (same state code);
  // another shop's copy must never be used for this shop's bills.
  if (read<any>('billpro_shop')?.id !== shop.id) removeShop();
  return 'not-saved';
}

/** A warning to show the user for a cache result, or null when nothing is missing. */
export function shopCacheWarning(result: ShopCacheResult): { title: string; description: string } | null {
  if (result === 'saved') return null;
  if (result === 'saved-without-images') {
    // Only returned after a non-empty image was actually left out.
    return {
      title: 'Some bill images not stored on this device',
      description:
        'The browser storage is full, so bills printed here may miss the signature, stamp or logo. Try smaller images or clear old browser data.',
    };
  }
  return {
    title: 'Shop details not fully stored on this device',
    description:
      'The browser storage is full or blocked, so bills printed here may miss shop details. Clear old browser data and sign in again.',
  };
}

/** True when the shop cached on this device is the given shop. */
const cachedShopIs = (shopId: string) => read<any>('billpro_shop')?.id === shopId;

export const STORAGE_FULL_MESSAGE =
  "This browser's storage is full or blocked, so your sign-in could not be saved on this device. Clear old browser data (or use another browser) and sign in again.";

const SESSION_KEYS = ['billpro_token', 'billpro_refresh_token', 'billpro_user'] as const;

/**
 * Stores a login/signup session on this device. Never leaves a half-written session behind:
 * - the small sign-in keys go first, so the (possibly large) shop cannot crowd them out;
 * - billing needs the shop's state code for the GST split (CGST/SGST vs IGST), so if this
 *   shop's details cannot be stored at all, the device is signed out, the previous shop is
 *   put back, and an error is thrown instead of billing with the wrong tax.
 * Returns a warning to show when only part of the shop could be stored.
 */
export function storeLoginSession(data: any): { title: string; description: string } | null {
  const shopId: string | undefined = data.shop?.id;
  const prevShopId = tryGet('billpro_shop_id');
  const prevShop = tryGet('billpro_shop');
  const prevSession = SESSION_KEYS.map((key) => [key, tryGet(key)] as const);

  /** Sign out and put the previous shop back, so the id and the cached shop always match. */
  const fail = (): never => {
    // Put back whatever session was here before (e.g. another tab's sign-in), not an empty one.
    for (const [key, value] of prevSession) {
      if (value === null || !trySet(key, value)) tryRemove(key);
    }
    if (prevShop === null) removeShop();
    else if (!writeShop(prevShop)) {
      let small: string | null = null;
      try {
        small = JSON.stringify(basicShop(JSON.parse(prevShop)));
      } catch {
        /* corrupt */
      }
      // Without a copy of the shop, billing finds no state code (cachedShopStateCode gives '')
      // rather than another shop's.
      if (!small || !writeShop(small)) removeShop();
    }
    // The id goes back even without the shop copy: counter PIN sign-in on this device needs it.
    if (!prevShopId || !trySet('billpro_shop_id', prevShopId)) tryRemove('billpro_shop_id');
    throw new Error(STORAGE_FULL_MESSAGE);
  };

  const writeSessionKeys = () =>
    trySet('billpro_token', data.tokens.accessToken) &&
    trySet('billpro_refresh_token', data.tokens.refreshToken) &&
    trySet('billpro_user', JSON.stringify(data.user));

  if (!writeSessionKeys()) {
    makeRoomFor(shopId);
    if (!writeSessionKeys()) fail();
  }

  // Sign-in responses leave out the bill images (they are large) but say which exist and
  // which version (settings.invoiceImageVersions). Keep this device's cached image only while
  // it is still the current one, so a removed or replaced signature is never printed. The
  // background shop refresh then brings any missing image.
  const cachedShop = read<any>('billpro_shop');
  let shop = data.shop;
  if (cachedShop?.id && cachedShop.id === shopId) {
    const serverVersions = data.shop?.settings?.invoiceImageVersions || {};
    const cachedVersions = cachedShop.settings?.invoiceImageVersions || {};
    const images: Record<string, string> = {};
    for (const key of SHOP_IMAGE_KEYS) {
      // Kept only when it is provably the server's current image (same version). An image cached
      // without a version may have been replaced since: the background refresh brings it.
      if (cachedShop.settings?.[key] && serverVersions[key] && serverVersions[key] === cachedVersions[key]) {
        images[key] = cachedShop.settings[key];
      }
    }
    shop = { ...data.shop, settings: { ...images, ...(data.shop?.settings || {}) } };
  }

  const result = saveCachedShop(shop);
  // Every API request goes out for the stored shop id, and billing uses the cached shop's
  // state code: both must be this shop.
  if (tryGet('billpro_shop_id') !== shopId || (result === 'not-saved' && !cachedShopIs(shopId as string))) fail();
  return shopCacheWarning(result);
}

/**
 * Stores tokens from a session refresh. The refresh token is rotated by the server (the old one
 * stops working), so it is written first; if storage is full, this shop's cached images are
 * dropped to make room; the returned warning then tells the user. `stored` is false if the
 * tokens still could not be stored.
 */
export function storeRefreshedTokens(
  accessToken: string,
  refreshToken: string
): { stored: boolean; warning: { title: string; description: string } | null } {
  const write = () => trySet('billpro_refresh_token', refreshToken) && trySet('billpro_token', accessToken);
  if (write()) return { stored: true, warning: null };
  // Only this shop's own images may go; the cached shop itself is never removed here.
  const freed = makeRoomFor(tryGet('billpro_shop_id') || undefined, { keepOtherShop: true });
  if (!write()) {
    return {
      stored: false,
      warning: {
        title: 'Could not keep you signed in on this device',
        description: "This browser's storage is full. Clear old browser data, then sign in again.",
      },
    };
  }
  return { stored: true, warning: freed === 'dropped-own-images' ? shopCacheWarning('saved-without-images') : null };
}

/** Roles allowed to manage catalog, stock, purchases, returns, expenses and reports. */
export const MANAGER_ROLES: UserRole[] = ['OWNER', 'MANAGER'];

export const hasRole = (role: UserRole | undefined, allowed?: UserRole[]) =>
  !allowed || (!!role && allowed.includes(role));

/** Current signed-in user + active shop, as stored on this device (re-read when it changes). */
export function useSession() {
  const shopVersion = useShopCacheVersion();
  return useMemo(() => {
    const user = read<User>('billpro_user');
    const shop = readCachedShop<Shop & { address?: string; email?: string }>();
    const role = user?.role;
    return {
      user,
      shop,
      role,
      isOwner: role === 'OWNER',
      isManager: hasRole(role, MANAGER_ROLES),
    };
  }, [shopVersion]);
}
