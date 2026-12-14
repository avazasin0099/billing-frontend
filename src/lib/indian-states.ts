/** GST state / UT codes (kept in sync with the backend INDIAN_STATES map). */
export const INDIAN_STATES: Array<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const stateName = (code?: string) => INDIAN_STATES.find((s) => s.code === code)?.name || '';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Inline GSTIN error message, or undefined when valid / empty. */
export const gstinError = (gstin: string, stateCode?: string): string | undefined => {
  if (!gstin) return undefined;
  if (!GSTIN_REGEX.test(gstin)) return 'GSTIN must be 15 characters, e.g. 27AAAAA0000A1Z5';
  if (stateCode && gstin.slice(0, 2) !== stateCode) return `GSTIN starts with ${gstin.slice(0, 2)} but the state code is ${stateCode}`;
  return undefined;
};

/**
 * The shop's state code as cached on this device, or '' when unknown. Reads the small
 * 'billpro_shop_state' key first: the full cached shop can hold large images.
 */
export const cachedShopStateCode = (): string => {
  try {
    // "<shopId>:<stateCode>", trusted only for the shop this device is signed in to.
    const shopId = localStorage.getItem('billpro_shop_id');
    if (!shopId) return '';
    const small = localStorage.getItem('billpro_shop_state') || '';
    const sep = small.lastIndexOf(':');
    if (sep > 0 && small.slice(0, sep) === shopId) return small.slice(sep + 1);
    // Same rule for the full copy: another shop's state would split GST wrongly.
    const shop = JSON.parse(localStorage.getItem('billpro_shop') || '{}');
    return shop?.id === shopId ? (shop.stateCode as string) || '' : '';
  } catch {
    return '';
  }
};

/** Default state for new parties: the shop's own state. */
export const shopStateCode = (): string => cachedShopStateCode() || '27';
