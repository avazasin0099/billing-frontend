import React, { useEffect, useRef, useState } from 'react';
import { Printer, Save, Store, Sun, Moon, Monitor, Palette, ReceiptIndianRupee as Receipt, Check, Upload, Trash2, ImageIcon, Stamp } from 'lucide-react';
import { resizeImage, type ResizeImageOptions } from '@/lib/image';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { Card, CardHeader, CardTitle, Input, Textarea } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader, ErrorState, Skeleton } from '@/components/ui/page';
import { toast } from '@/components/ui/toast';
import { api } from '@/services/api-client';
import { applyTheme, getStoredTheme, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { saveCachedShop, shopCacheWarning, useSession } from '@/lib/session';

type PrinterWidth = '3inch' | '2inch' | 'a4';

/** Radio-card group: a standard, keyboard-accessible single choice with a visible description. */
function ChoiceGroup<T extends string>({
  name,
  legend,
  value,
  onChange,
  options,
}: {
  name: string;
  legend: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint: string; Icon: React.ElementType }[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-fg">{legend}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {options.map(({ value: v, label, hint, Icon }) => {
          const active = value === v;
          return (
            <label
              key={v}
              className={cn(
                'relative flex cursor-pointer gap-3 rounded-card border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring',
                active ? 'border-primary bg-primary-soft' : 'border-border-strong bg-surface hover:bg-surface-2'
              )}
            >
              <input type="radio" name={name} value={v} checked={active} onChange={() => onChange(v)} className="sr-only" />
              <Icon className={cn('mt-0.5 size-5 shrink-0', active ? 'text-accent' : 'text-fg-subtle')} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{label}</span>
                <span className="block text-xs text-fg-muted">{hint}</span>
              </span>
              {active && <Check className="absolute right-3 top-3 size-4 text-accent" aria-hidden="true" />}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Image picker with preview, Upload/Change and Remove buttons. The image is resized in the browser. */
function ImageUpload({
  label,
  noun,
  hint,
  value,
  onChange,
  resizeOptions,
  previewClassName = 'size-20',
  onBusyChange,
  readOnlyReason,
}: {
  /** When set, the image can be seen but not changed; the reason is shown instead of the buttons. */
  readOnlyReason?: string;
  /** Called with +1 when processing starts and -1 when it ends. */
  onBusyChange?: (delta: 1 | -1) => void;
  label: string;
  /** Lower-case name used on buttons and toasts, e.g. "logo". */
  noun: string;
  hint: string;
  value: string;
  onChange: (dataUrl: string) => void;
  resizeOptions?: ResizeImageOptions;
  previewClassName?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Only the latest pick may update the value (a large earlier photo can finish later).
  const latestRequest = useRef(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const title = noun.charAt(0).toUpperCase() + noun.slice(1);

  // A photo that finishes after this uploader is gone must not change the form.
  useEffect(
    () => () => {
      latestRequest.current++;
    },
    []
  );

  // Tell the page while a photo is being processed, so it can hold "Save settings".
  useEffect(() => {
    if (!isProcessing) return;
    onBusyChange?.(1);
    return () => onBusyChange?.(-1);
  }, [isProcessing, onBusyChange]);

  const handleChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // let the same file be picked again
    if (!file) return;
    const request = ++latestRequest.current;
    setIsProcessing(true);
    try {
      const { dataUrl, paper } = await resizeImage(file, resizeOptions);
      if (request !== latestRequest.current) return;
      onChange(dataUrl);
      if (paper === 'none-found') {
        toast.warning(
          `${title} added, background kept`,
          'No plain white paper was found around the ink, so the image is used as it is. For a clean print, photograph it on plain white paper and crop the photo so only the paper shows. Click "Save settings" to keep it.'
        );
      } else {
        toast.info(`${title} ready`, 'Click "Save settings" to keep it.');
      }
    } catch (err: any) {
      if (request === latestRequest.current) toast.error(`${title} not added`, err.message);
    } finally {
      if (request === latestRequest.current) setIsProcessing(false);
    }
  };

  const remove = () => {
    latestRequest.current++; // a photo still processing must not bring it back
    setIsProcessing(false);
    onChange('');
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-fg">{label}</p>
      <div className="flex items-center gap-4">
        <div
          className={cn(
            'flex shrink-0 items-center justify-center overflow-hidden rounded-card border border-border bg-white p-1',
            previewClassName
          )}
        >
          {value ? (
            <img src={value} alt={label} className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageIcon className="size-7 text-fg-subtle" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 space-y-2">
          {readOnlyReason ? (
            <p className="text-xs text-fg-muted">{readOnlyReason}</p>
          ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              isLoading={isProcessing}
              disabled={isProcessing}
              onClick={() => inputRef.current?.click()}
            >
              <Upload /> {value ? `Change ${noun}` : `Upload ${noun}`}
            </Button>
            {value && (
              <Button type="button" variant="ghost" size="sm" onClick={remove}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
          )}
          <p className="text-xs text-fg-subtle">{hint}</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleChosen}
        />
      </div>
    </div>
  );
}

// Signature and stamp photos: keep enough detail for print and drop the white paper.
// Capped at 120 KB each so logo + stamp + signature stay well inside the browser's storage.
const INK_IMAGE: ResizeImageOptions = { maxSize: 480, maxBytes: 120_000, transparentWhite: true };

export default function SettingsPage() {
  const { isOwner } = useSession();
  // Start EMPTY and load the real shop. (Previously these were pre-filled with a demo shop,
  // and saving without a successful load wrote that fake GSTIN/address onto the real shop.)
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [invoiceTagline, setInvoiceTagline] = useState('');
  const [invoiceTerms, setInvoiceTerms] = useState('');
  const [invoiceLogo, setInvoiceLogo] = useState('');
  const [invoiceStamp, setInvoiceStamp] = useState('');
  const [invoiceSignature, setInvoiceSignature] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [printerWidth, setPrinterWidth] = useState<PrinterWidth>('3inch');
  const [enableNegativeStock, setEnableNegativeStock] = useState(false);
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Images still being processed: saving now would send the old image.
  const [busyUploads, setBusyUploads] = useState(0);
  const onUploadBusy = React.useCallback((delta: 1 | -1) => setBusyUploads((n) => Math.max(0, n + delta)), []);
  const [theme, setTheme] = useState<Theme>(getStoredTheme());
  // What was loaded, and for which shop. Images go in the save only when changed here, so a
  // stamp or signature changed meanwhile on another device is not overwritten with this copy.
  const loaded = useRef<{ shopId: string | null; images: Record<string, string> }>({ shopId: null, images: {} });

  const load = () => {
    setIsLoading(true);
    setLoadError(null);
    api
      .get('/staff/settings')
      .then((shop) => {
        loaded.current = {
          shopId: shop?.id ?? null,
          images: {
            invoiceLogo: shop?.settings?.invoiceLogo || '',
            invoiceStamp: shop?.settings?.invoiceStamp || '',
            invoiceSignature: shop?.settings?.invoiceSignature || '',
          },
        };
        setShopName(shop?.name || '');
        setPhone(shop?.phone || '');
        setEmail(shop?.email || '');
        setInvoiceTagline(shop?.settings?.invoiceTagline || '');
        setInvoiceTerms(shop?.settings?.invoiceTerms || '');
        setInvoiceLogo(shop?.settings?.invoiceLogo || '');
        setInvoiceStamp(shop?.settings?.invoiceStamp || '');
        setInvoiceSignature(shop?.settings?.invoiceSignature || '');
        setAddress(shop?.address || '');
        setGstin(shop?.gstin || '');
        setPrinterWidth(shop?.settings?.thermalPrinterWidth || '3inch');
        setEnableNegativeStock(!!shop?.settings?.enableNegativeStock);
        setInvoicePrefix(shop?.settings?.invoicePrefix || 'INV');
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setIsLoading(false));
  };

  useEffect(load, []);

  const chooseTheme = (t: Theme) => {
    setTheme(t);
    applyTheme(t);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyUploads > 0) {
      toast.info('Image still processing', 'Wait a moment, then click "Save settings" again.');
      return;
    }
    let currentShopId: string | null = null;
    try {
      currentShopId = localStorage.getItem('billpro_shop_id');
    } catch {
      /* treated as a different shop below */
    }
    if (!loaded.current.shopId || currentShopId !== loaded.current.shopId) {
      toast.error('Settings not saved', 'You switched shop or account in another tab. Reload this page, then make your changes again.');
      return;
    }
    // Only the images changed on this page (stamp and signature only for the owner).
    const changedImages: Record<string, string> = {};
    const images: Record<string, string> = { invoiceLogo, ...(isOwner ? { invoiceStamp, invoiceSignature } : {}) };
    for (const [key, value] of Object.entries(images)) {
      if (value !== loaded.current.images[key]) changedImages[key] = value;
    }
    // What the form showed when Save was clicked (an image may be picked while this save runs).
    const shown = { invoiceLogo, invoiceStamp, invoiceSignature };
    setIsSaving(true);
    try {
      const updated = await api.patch('/staff/settings', {
        name: shopName,
        phone,
        email: email.trim(),
        address,
        gstin,
        settings: {
          invoiceTagline: invoiceTagline.trim(),
          invoiceTerms: invoiceTerms.trim(),
          // Unchanged images are left out: the server keeps what it has.
          ...changedImages,
          thermalPrinterWidth: printerWidth,
          enableNegativeStock,
          invoicePrefix,
          roundOffTotal: true,
        },
      });
      // Keep the cached shop (used by the top bar and printed receipts) in sync.
      let cached: any = {};
      try {
        cached = JSON.parse(localStorage.getItem('billpro_shop') || '{}');
      } catch {
        /* corrupt cache: rebuild it below */
      }
      // The server returns the whole shop (id, state code, ...), so the cache is complete even
      // when the old copy was missing or corrupt.
      const nextShop = {
        ...cached,
        ...(updated && typeof updated === 'object' ? updated : {}),
        name: updated?.name ?? shopName,
        phone: updated?.phone ?? phone,
        email: updated?.email ?? email,
        address: updated?.address ?? address,
        gstin: updated?.gstin ?? gstin,
        settings: updated?.settings ?? cached.settings,
      };
      // The server's images are now the baseline (and on screen), including any changed elsewhere.
      if (updated?.settings) {
        const saved = {
          invoiceLogo: updated.settings.invoiceLogo || '',
          invoiceStamp: updated.settings.invoiceStamp || '',
          invoiceSignature: updated.settings.invoiceSignature || '',
        };
        loaded.current.images = saved;
        // Only where the form still shows what was sent: an image picked during the save stays
        // (it differs from the new baseline, so the next save sends it).
        setInvoiceLogo((cur) => (cur === shown.invoiceLogo ? saved.invoiceLogo : cur));
        setInvoiceStamp((cur) => (cur === shown.invoiceStamp ? saved.invoiceStamp : cur));
        setInvoiceSignature((cur) => (cur === shown.invoiceSignature ? saved.invoiceSignature : cur));
      } else {
        loaded.current.images = { ...loaded.current.images, ...changedImages };
      }
      const warning = shopCacheWarning(saveCachedShop(nextShop));
      if (warning) toast.warning(`Settings saved. ${warning.title}`, warning.description);
      else toast.success('Settings saved');
    } catch (err: any) {
      toast.error('Settings not saved', err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-4xl space-y-4 sm:space-y-6">
        <PageHeader title="Settings" description="Shop details printed on bills, printing and billing preferences." />

        {loadError && (
          <Card>
            <ErrorState message={loadError} onRetry={load} />
          </Card>
        )}

        {!loadError && (
          <form onSubmit={handleSaveSettings} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Store className="size-5 text-fg-subtle" aria-hidden="true" />
                  Shop details
                </CardTitle>
              </CardHeader>
              {isLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-10 w-full" />
                  <div className="grid grid-cols-2 gap-4">
                    <Skeleton className="h-10" />
                    <Skeleton className="h-10" />
                  </div>
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <div className="space-y-4">
                  <ImageUpload
                    label="Shop logo"
                    noun="logo"
                    hint="Printed at the top of the A4 invoice. PNG or JPG, square works best."
                    value={invoiceLogo}
                    onChange={setInvoiceLogo}
                    onBusyChange={onUploadBusy}
                  />
                  <Input
                    label="Shop name"
                    hint="Printed at the top of every bill."
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Your shop name"
                  />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                      label="Phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Shop phone number"
                    />
                    <Input
                      label="GSTIN"
                      hint="Leave blank if the shop is not GST-registered."
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/\s/g, ''))}
                      placeholder="15-character GSTIN"
                      maxLength={15}
                      className="font-mono uppercase"
                    />
                  </div>
                  <Input
                    label="Address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop number, street, area, city, PIN"
                  />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                      label="Email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="contact@yourshop.in"
                    />
                    <Input
                      label="Tagline on A4 invoice"
                      value={invoiceTagline}
                      onChange={(e) => setInvoiceTagline(e.target.value)}
                      placeholder="Retail | Wholesale | Sales & Service"
                      maxLength={120}
                    />
                  </div>
                  <Textarea
                    label="Terms & conditions on A4 invoice"
                    hint="One term per line. Leave blank to use the standard terms."
                    value={invoiceTerms}
                    onChange={(e) => setInvoiceTerms(e.target.value)}
                    rows={4}
                    maxLength={1500}
                    placeholder={'Goods once sold will not be taken back or exchanged.\nAll disputes are subject to local jurisdiction.'}
                  />
                </div>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Stamp className="size-5 text-fg-subtle" aria-hidden="true" />
                  Stamp &amp; signature on bills
                </CardTitle>
              </CardHeader>
              {isLoading ? (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-fg-muted">
                    Printed above "Authorized Signatory" at the bottom of every A4 invoice and its PDF.
                  </p>
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <ImageUpload
                      label="Shop stamp / seal"
                      noun="stamp"
                      hint="Stamp it on white paper, photograph it and crop to the paper. The paper is removed."
                      value={invoiceStamp}
                      onChange={setInvoiceStamp}
                      onBusyChange={onUploadBusy}
                      readOnlyReason={isOwner ? undefined : 'Only the shop owner can change the stamp.'}
                      resizeOptions={INK_IMAGE}
                      previewClassName="size-24"
                    />
                    <ImageUpload
                      label="Signature"
                      noun="signature"
                      hint="Sign on white paper, photograph it and crop to the paper. The paper is removed."
                      value={invoiceSignature}
                      onChange={setInvoiceSignature}
                      onBusyChange={onUploadBusy}
                      readOnlyReason={isOwner ? undefined : 'Only the shop owner can change the signature.'}
                      resizeOptions={INK_IMAGE}
                      previewClassName="h-24 w-36"
                    />
                  </div>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Printer className="size-5 text-fg-subtle" aria-hidden="true" />
                  Printing
                </CardTitle>
              </CardHeader>
              <ChoiceGroup<PrinterWidth>
                name="printer-width"
                legend="Default bill format"
                value={printerWidth}
                onChange={setPrinterWidth}
                options={[
                  { value: '3inch', label: '80 mm thermal', hint: 'Standard counter receipt printer', Icon: Receipt },
                  { value: '2inch', label: '58 mm thermal', hint: 'Compact / Bluetooth printer', Icon: Receipt },
                  { value: 'a4', label: 'A4 tax invoice', hint: 'Laser or inkjet printer', Icon: Printer },
                ]}
              />
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="size-5 text-fg-subtle" aria-hidden="true" />
                  Billing
                </CardTitle>
              </CardHeader>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <Input
                  label="Invoice number prefix"
                  hint="1–10 letters or digits, e.g. INV → INV/2026-27/0001."
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10))}
                  placeholder="INV"
                />
                <div>
                  <p className="mb-1.5 text-sm font-medium text-fg">Stock</p>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={enableNegativeStock}
                      onChange={(e) => setEnableNegativeStock(e.target.checked)}
                      className="mt-0.5 size-4 rounded border-border-strong accent-[rgb(var(--primary))]"
                    />
                    <span className="text-sm">
                      <span className="block text-fg">Allow selling when stock is zero</span>
                      <span className="block text-xs text-fg-muted">Stock can go negative until the next purchase is recorded.</span>
                    </span>
                  </label>
                </div>
              </div>
            </Card>

            <div className="flex justify-end">
              <Button type="submit" size="lg" isLoading={isSaving} disabled={isLoading || busyUploads > 0}>
                <Save /> Save settings
              </Button>
            </div>
          </form>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Palette className="size-5 text-fg-subtle" aria-hidden="true" />
              Appearance
            </CardTitle>
          </CardHeader>
          <ChoiceGroup<Theme>
            name="theme"
            legend="Theme (this device only)"
            value={theme}
            onChange={chooseTheme}
            options={[
              { value: 'light', label: 'Light', hint: 'Best in bright shops', Icon: Sun },
              { value: 'dark', label: 'Dark', hint: 'Low-light counters', Icon: Moon },
              { value: 'system', label: 'System', hint: 'Follow the device setting', Icon: Monitor },
            ]}
          />
        </Card>
      </div>
    </DashboardLayout>
  );
}
