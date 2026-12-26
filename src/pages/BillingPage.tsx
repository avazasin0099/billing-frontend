import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Barcode,
  Trash2,
  Plus,
  Minus,
  PauseCircle,
  PlayCircle,
  CreditCard,
  Printer,
  CheckCircle2,
  ShoppingBag,
  UserPlus,
  Volume2,
  VolumeX,
  PackageOpen,
  Pencil,
  Check,
  X,
  Info,
  Banknote,
  Smartphone,
  BookUser,
  NotebookPen,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { Card, Badge, Input, Textarea } from '@/components/ui/card';
import { controlClass } from '@/components/ui/field';
import { Button, IconButton } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, Tabs } from '@/components/ui/page';
import { toast } from '@/components/ui/toast';
import { api, ApiError } from '@/services/api-client';
import { formatCurrency, formatDate, cn } from '@/lib/utils';
import { categoryIcon } from '@/lib/category-icon';
import { BillDocument, PrintPortal, usePrintColor } from '@/components/billing/bill-document';
import { BillPdfButtons } from '@/components/billing/bill-pdf-buttons';
import { CustomerPicker } from '@/components/billing/customer-picker';
import { useSession, useShopCacheVersion } from '@/lib/session';
import { Item, CartItem, Customer, PaymentMethod } from '@/types';
import { LocalDbService, newUuid, localIsoDate } from '@/offline/pending-operations';
import { SyncManager } from '@/offline/sync-manager';
import { posAudio } from '@/lib/sound';
import { NumberInput } from '@/components/ui/number-input';
import { cachedShopStateCode, shopStateCode as defaultPartyStateCode } from '@/lib/indian-states';

// The open bill is kept in localStorage per shop so leaving the Billing page (or a refresh)
// does not wipe the cart, held bills or the selected customer.
type PosDraft = {
  cart: CartItem[];
  heldCarts: { id: string; name: string; cart: CartItem[]; customerId?: string }[];
  selectedCustomerId: string;
};
const posDraftKey = () => `billpro_pos_draft_${localStorage.getItem('billpro_shop_id') || 'default'}`;
function readPosDraft(): Partial<PosDraft> {
  try {
    const raw = localStorage.getItem(posDraftKey());
    return raw ? (JSON.parse(raw) as Partial<PosDraft>) : {};
  } catch {
    return {};
  }
}

export default function BillingPosPage() {
  const initialDraft = React.useMemo(readPosDraft, []);
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');

  // Cart state
  const [cart, setCart] = useState<CartItem[]>(() => (Array.isArray(initialDraft.cart) ? initialDraft.cart : []));
  // Inline per-line price editing (for the current bill only)
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [heldCarts, setHeldCarts] = useState<{ id: string; name: string; cart: CartItem[]; customerId?: string }[]>(() =>
    Array.isArray(initialDraft.heldCarts) ? initialDraft.heldCarts : []
  );

  // Customer state
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() => initialDraft.selectedCustomerId || '');

  // Save the open bill whenever it changes.
  useEffect(() => {
    try {
      const draft: PosDraft = { cart, heldCarts, selectedCustomerId };
      if (cart.length === 0 && heldCarts.length === 0 && !selectedCustomerId) {
        localStorage.removeItem(posDraftKey());
      } else {
        localStorage.setItem(posDraftKey(), JSON.stringify(draft));
      }
    } catch {
      /* storage full / blocked — the bill still works, it just won't survive navigation */
    }
  }, [cart, heldCarts, selectedCustomerId]);

  // Quick Customer Modal
  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);
  const customerPickerOpenRef = useRef<(() => void) | null>(null);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  // New customers use the shop's own state (walk-in customers are local).
  const shopVersion = useShopCacheVersion();
  const newCustStateCode = React.useMemo(defaultPartyStateCode, [shopVersion]);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [splitPayments, setSplitPayments] = useState<{ method: PaymentMethod; amount: number; reference?: string }[]>([]);
  const [transactionRef, setTransactionRef] = useState('');
  const [activePaymentTab, setActivePaymentTab] = useState<PaymentMethod>('CASH');

  // Receipt modal state
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [lastInvoice, setLastInvoice] = useState<any>(null);
  const { shop } = useSession();
  // Default print format comes from Settings (thermalPrinterWidth), not a hard-coded A4.
  // Follows the setting live (it may be refreshed from the server after this page opened) until
  // the user picks a format here.
  const [chosenWidth, setPrinterWidth] = useState<'3inch' | '2inch' | 'a4' | null>(null);
  const printerWidth = chosenWidth ?? ((shop?.settings?.thermalPrinterWidth as '3inch' | '2inch' | 'a4') || '3inch');
  const [printColor, setPrintColor] = usePrintColor();
  const [confirmClear, setConfirmClear] = useState(false);

  const [soundActive, setSoundActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();
  const [checkoutKey, setCheckoutKey] = useState('');

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Mobile only: the sticky bottom bar scrolls the bill section into view.
  const billSectionRef = useRef<HTMLElement>(null);

  // Only OWNER / MANAGER may change a line's price (the server enforces this too; offline
  // cashier overrides are flagged for manager review on sync).
  const canEditPrice = React.useMemo(() => {
    try {
      const role = JSON.parse(localStorage.getItem('billpro_user') || '{}').role;
      return role === 'OWNER' || role === 'MANAGER';
    } catch {
      return false;
    }
  }, []);

  // Sound toggle
  const toggleSound = () => {
    const nextState = !soundActive;
    setSoundActive(nextState);
    posAudio.setSoundEnabled(nextState);
  };

  // Fetch items & customers (or use cached IndexedDB if offline)
  const loadCatalog = useCallback(async () => {
    try {
      const [itemsData, customersData] = await Promise.all([
        api.get('/items', { limit: 200 }).catch(async () => {
          const cached = await LocalDbService.getCachedItems();
          return { items: cached };
        }),
        api.get('/parties/customers', { limit: 100 }).catch(async () => {
          const cached = await LocalDbService.getCachedCustomers();
          return { customers: cached };
        }),
      ]);

      const itemList = itemsData?.items || itemsData || [];
      setItems(itemList);
      // A restored cart carries the item as it was when added — swap in the fresh copy so stock
      // checks use current numbers, and drop products that no longer exist.
      if (Array.isArray(itemList) && itemList.length > 0) {
        const byId = new Map<string, Item>(itemList.map((i: Item) => [i.id, i]));
        setCart((prev) =>
          prev.filter((ci) => byId.has(ci.item.id)).map((ci) => ({ ...ci, item: byId.get(ci.item.id) as Item }))
        );
      }
      if (itemList.length > 0) {
        LocalDbService.cacheItems(itemList);
      }

      const cats = Array.from(new Set(itemList.map((i: Item) => i.category || 'General'))) as string[];
      setCategories(cats);

      const custList = customersData?.customers || customersData || [];
      setCustomers(custList);
      if (custList.length > 0) {
        LocalDbService.cacheCustomers(custList);
      }
    } catch (err) {
      console.error('Failed to load items:', err);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Filtered items
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = items.filter((item) => {
    const matchesCat = selectedCategory === 'ALL' || (item.category || 'General') === selectedCategory;
    const matchesQuery =
      !normalizedQuery ||
      (item.name || '').toLowerCase().includes(normalizedQuery) ||
      (item.barcode || '').toLowerCase().includes(normalizedQuery) ||
      (item.sku || '').toLowerCase().includes(normalizedQuery) ||
      (item.hsnCode || '').toLowerCase().includes(normalizedQuery);
    return matchesCat && matchesQuery && item.isActive;
  });

  // Supplier (shop) state code, persisted at login — needed to decide intra- vs inter-state GST.
  const shopStateCode = React.useMemo(cachedShopStateCode, [shopVersion]);

  // Inter-state when the selected customer's state differs from the shop's. Walk-in (no customer)
  // defaults to intra-state, matching the backend's GstService.isInterstate.
  const isInterstate = React.useMemo(() => {
    const cust = customers.find((c) => c.id === selectedCustomerId);
    const custState = cust?.stateCode?.trim();
    if (!custState || !shopStateCode) return false;
    return custState !== shopStateCode.trim();
  }, [customers, selectedCustomerId, shopStateCode]);

  // Deterministic Line Math — mirrors backend GstService.calculateLine exactly (intra/inter-state
  // split, cess, tax-inclusive back-calc) so the on-screen breakup never drifts from what is stored.
  const recalculateCartItem = (
    item: Item,
    quantity: number,
    discountAmount: number,
    interstate: boolean,
    // Per-bill price override. When provided, this unit price is used for this line instead of the
    // catalogue sellingPrice — lets the cashier edit the rate for a single bill without touching the item master.
    unitPriceOverride?: number
  ): CartItem => {
    const round = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
    const unitPrice =
      unitPriceOverride != null && Number.isFinite(unitPriceOverride) && unitPriceOverride >= 0
        ? round(unitPriceOverride)
        : Number(item.sellingPrice);
    const grossAmount = round(unitPrice * quantity);
    const net = Math.max(0, grossAmount - discountAmount);

    const rate = Number(item.gstRate) || 0;
    const cessRate = Number(item.cessRate) || 0;
    const effectiveTotalRate = rate + cessRate;

    let taxableAmount: number;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let cessAmount = 0;

    if (item.isTaxInclusive) {
      taxableAmount = round(net / (1 + effectiveTotalRate / 100));
      const totalTaxPlusCess = round(net - taxableAmount);
      if (effectiveTotalRate > 0) {
        const totalGst = round(totalTaxPlusCess * (rate / effectiveTotalRate));
        cessAmount = round(totalTaxPlusCess - totalGst);
        if (interstate) {
          igstAmount = totalGst;
        } else {
          cgstAmount = round(totalGst / 2);
          sgstAmount = round(totalGst - cgstAmount);
        }
      }
    } else {
      taxableAmount = round(net);
      if (rate > 0) {
        if (interstate) {
          igstAmount = round(taxableAmount * (rate / 100));
        } else {
          cgstAmount = round(taxableAmount * (rate / 2 / 100));
          sgstAmount = round(taxableAmount * (rate / 2 / 100));
        }
      }
      if (cessRate > 0) cessAmount = round(taxableAmount * (cessRate / 100));
    }

    const totalTax = round(cgstAmount + sgstAmount + igstAmount + cessAmount);
    const lineTotal = round(taxableAmount + totalTax);

    return {
      item,
      quantity,
      unitPrice,
      discountAmount,
      taxableAmount,
      gstRate: rate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      totalTaxAmount: totalTax,
      lineTotal,
    };
  };

  // Re-split existing cart lines when the intra/inter-state status flips (e.g. customer changed).
  useEffect(() => {
    setCart((prev) =>
      prev.map((ci) => ({ ...recalculateCartItem(ci.item, ci.quantity, ci.discountAmount, isInterstate, ci.unitPrice), note: ci.note }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInterstate]);

  // Stock guard: block quantities above what is in stock (unless the shop allows negative stock).
  const allowNegativeStock = !!shop?.settings?.enableNegativeStock;
  const hasStockFor = (item: Item, requestedQty: number): boolean => {
    if (allowNegativeStock) return true;
    const available = Number(item.currentStock) || 0;
    if (requestedQty <= available) return true;
    posAudio.playErrorBuzz();
    const unit = item.unit?.code || 'pcs';
    toast.error(
      available <= 0 ? `"${item.name}" is out of stock` : 'Not enough stock',
      available <= 0
        ? 'Add stock through Purchases or Inventory before billing this item.'
        : `Only ${Number(available.toFixed(3))} ${unit} of "${item.name}" available.`
    );
    return false;
  };

  // Cart operations
  const addToCart = (item: Item) => {
    const existingQty = cart.find((ci) => ci.item.id === item.id)?.quantity || 0;
    if (!hasStockFor(item, existingQty + 1)) return;
    posAudio.playScanBeep();
    setCart((prev) => {
      const existing = prev.find((ci) => ci.item.id === item.id);
      if (existing) {
        return prev.map((ci) =>
          ci.item.id === item.id
            ? { ...recalculateCartItem(item, ci.quantity + 1, ci.discountAmount, isInterstate, ci.unitPrice), note: ci.note }
            : ci
        );
      }
      return [...prev, recalculateCartItem(item, 1, 0, isInterstate)];
    });
  };

  const updateQuantity = (itemId: string, newQty: number) => {
    if (newQty <= 0) {
      removeFromCart(itemId);
      return;
    }
    const line = cart.find((ci) => ci.item.id === itemId);
    if (line && newQty > line.quantity && !hasStockFor(line.item, newQty)) return;
    setCart((prev) =>
      prev.map((ci) =>
        ci.item.id === itemId ? { ...recalculateCartItem(ci.item, newQty, ci.discountAmount, isInterstate, ci.unitPrice), note: ci.note } : ci
      )
    );
  };

  const updateDiscount = (itemId: string, discount: number) => {
    setCart((prev) =>
      prev.map((ci) =>
        ci.item.id === itemId ? { ...recalculateCartItem(ci.item, ci.quantity, discount, isInterstate, ci.unitPrice), note: ci.note } : ci
      )
    );
  };

  // Edit the unit price for a single line of the current bill only. The catalogue sellingPrice is
  // left untouched — a blank/invalid entry falls back to the catalogue rate.
  const updateUnitPrice = (itemId: string, newPrice: number) => {
    setCart((prev) =>
      prev.map((ci) =>
        ci.item.id === itemId
          ? { ...recalculateCartItem(ci.item, ci.quantity, ci.discountAmount, isInterstate, newPrice), note: ci.note }
          : ci
      )
    );
  };

  // Per-line bill detail (model no., IMEI, serial no., warranty…). Printed under the item on the bill.
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const beginEditNote = (ci: CartItem) => {
    setNoteEditingId(ci.item.id);
    setNoteDraft(ci.note || '');
  };
  const commitNote = (itemId: string) => {
    const value = noteDraft.trim().slice(0, 500);
    setCart((prev) => prev.map((ci) => (ci.item.id === itemId ? { ...ci, note: value || undefined } : ci)));
    setNoteEditingId(null);
    setNoteDraft('');
  };

  // Open the inline price editor for a line, seeding the draft with the current unit price.
  const beginEditPrice = (ci: CartItem) => {
    setEditingPriceId(ci.item.id);
    setPriceDraft(String(ci.unitPrice));
  };

  // Commit the edited price (blank/invalid → revert to catalogue sellingPrice) and close the editor.
  const commitEditPrice = (itemId: string) => {
    const parsed = parseFloat(priceDraft);
    const item = cart.find((ci) => ci.item.id === itemId)?.item;
    const fallback = item ? Number(item.sellingPrice) : 0;
    updateUnitPrice(itemId, Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback);
    setEditingPriceId(null);
    setPriceDraft('');
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((ci) => ci.item.id !== itemId));
  };

  const clearCart = () => setCart([]);

  // Barcode enter handler
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;

    const code = barcodeInput.trim().toLowerCase();
    const matched = items.find((i) => (i.barcode || '').toLowerCase() === code);
    if (matched) {
      addToCart(matched);
      setBarcodeInput('');
    } else {
      posAudio.playErrorBuzz();
      toast.error(`No product with barcode ${barcodeInput.trim()}`, 'Check the code or add the product in Items.');
      setBarcodeInput('');
    }
  };

  // Bill totals
  const subtotal = cart.reduce((sum, ci) => sum + ci.unitPrice * ci.quantity, 0);
  const totalDiscounts = cart.reduce((sum, ci) => sum + ci.discountAmount, 0);
  const totalTaxable = cart.reduce((sum, ci) => sum + ci.taxableAmount, 0);
  const totalTax = cart.reduce((sum, ci) => sum + ci.totalTaxAmount, 0);
  const rawTotal = cart.reduce((sum, ci) => sum + ci.lineTotal, 0);
  const roundedTotal = Math.round(rawTotal);
  const roundOff = Math.round((roundedTotal - rawTotal + Number.EPSILON) * 100) / 100;

  // Hold / Recall cart
  const handleHoldCart = () => {
    if (cart.length === 0) return;
    const holdName = `Cart #${heldCarts.length + 1} (${cart.length} items - ${formatCurrency(roundedTotal)})`;
    setHeldCarts((prev) => [
      ...prev,
      { id: Date.now().toString(), name: holdName, cart, customerId: selectedCustomerId },
    ]);
    clearCart();
    setSelectedCustomerId('');
  };

  const handleRecallCart = (heldId: string) => {
    const target = heldCarts.find((h) => h.id === heldId);
    if (target) {
      setCart(target.cart);
      setSelectedCustomerId(target.customerId || '');
      setHeldCarts((prev) => prev.filter((h) => h.id !== heldId));
    }
  };

  // Open Checkout
  const handleOpenCheckout = () => {
    if (cart.length === 0) return;
    setActivePaymentTab('CASH');
    setSplitPayments([{ method: 'CASH', amount: roundedTotal }]);
    // Fresh idempotency key per checkout so retries/double-clicks can't double-post this bill.
    setCheckoutKey(newUuid());
    setIsPaymentModalOpen(true);
  };

  const handleSelectPaymentMethod = (method: PaymentMethod) => {
    setActivePaymentTab(method);
    // Auto-set the amount to full remaining or full total
    setSplitPayments([{ method, amount: roundedTotal }]);
  };

  const handleAddSplitPayment = (method: PaymentMethod) => {
    const alreadyAllocated = splitPayments.reduce((s, p) => s + p.amount, 0);
    const remaining = Math.max(0, roundedTotal - alreadyAllocated);
    setSplitPayments((prev) => [...prev, { method, amount: remaining }]);
  };

  const handleRemoveSplitPayment = (idx: number) => {
    setSplitPayments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateSplitAmount = (idx: number, amount: number) => {
    setSplitPayments((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, amount: Math.max(0, amount) } : p))
    );
  };

  // CREDIT ("Udhaar") is not money collected — it is the balance left on the customer's account,
  // so it never reduces the amount still due (which in turn forces a registered customer to be selected).
  const totalAllocated = splitPayments.reduce(
    (sum, p) => sum + (p.method === 'CREDIT' ? 0 : Number(p.amount)),
    0
  );
  const remainingBalance = Math.max(0, roundedTotal - totalAllocated);

  // Global keyboard shortcuts (F2 search, F3 customer, F8 barcode, F4 hold, F9 pay). Esc is handled by <Modal>.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F8') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        customerPickerOpenRef.current?.();
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (cart.length > 0) handleHoldCart();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length > 0 && !isPaymentModalOpen && !isReceiptModalOpen) {
          handleOpenCheckout();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, isPaymentModalOpen, isReceiptModalOpen, isQuickCustomerOpen]);

  // Customer picked from the search: keep it in the local list too, because GST type
  // (intra/inter-state) and the bill's "Bill to" are worked out from that list.
  const handlePickCustomer = (c: Customer | null) => {
    if (!c) {
      setSelectedCustomerId('');
      return;
    }
    setCustomers((prev) => (prev.some((x) => x.id === c.id) ? prev : [c, ...prev]));
    setSelectedCustomerId(c.id);
    LocalDbService.cacheCustomers([c]);
  };

  // Open the quick-add form, prefilled with what the cashier typed in the search.
  const openNewCustomer = (prefill: string) => {
    const t = prefill.trim();
    if (/^[\d\s+-]+$/.test(t) && t) {
      setNewCustName('');
      setNewCustPhone(t.replace(/\D/g, '').slice(-10));
    } else {
      setNewCustName(t);
      setNewCustPhone('');
    }
    setIsQuickCustomerOpen(true);
  };

  // Quick Customer Creation
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) {
      toast.error('Customer name is required');
      return;
    }
    setIsSavingCustomer(true);
    try {
      // New customers are local (shop's own state) — only name, mobile and address are asked.
      const created = await api.post('/parties/customers', {
        name: newCustName.trim(),
        phone: newCustPhone.trim() || undefined,
        billingAddress: newCustAddress.trim() || undefined,
        stateCode: newCustStateCode,
      });

      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      LocalDbService.cacheCustomers([created, ...customers]);

      setIsQuickCustomerOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      posAudio.playScanBeep();
      toast.success(`${created.name} added to this bill`);
    } catch (err: any) {
      toast.error('Could not save customer', err.message);
    } finally {
      setIsSavingCustomer(false);
    }
  };

  // Submit and Post Bill
  const handlePostInvoice = async () => {
    if (remainingBalance > 0 && !selectedCustomerId) {
      posAudio.playErrorBuzz();
      toast.error('Select a customer for udhaar', 'An unpaid balance can only be recorded against a registered customer.');
      return;
    }

    setIsSubmitting(true);

    // One key per checkout: used for the online POST *and* as the offline queue id, so a bill
    // whose online request reached the server just before the network dropped is never doubled.
    const billKey = checkoutKey || newUuid();

    const payload = {
      customerId: selectedCustomerId || undefined,
      invoiceDate: localIsoDate(),
      idempotencyKey: billKey,
      items: cart.map((ci) => ({
        itemId: ci.item.id,
        quantity: ci.quantity,
        unitPrice: ci.unitPrice,
        discountAmount: ci.discountAmount,
        description: ci.note?.trim() || undefined,
      })),
      payments: splitPayments
        // Drop CREDIT and zero tenders — the unpaid remainder is booked to the customer ledger server-side.
        .filter((p) => p.amount > 0 && p.method !== 'CREDIT')
        .map((p) => ({
          paymentMethod: p.method,
          amount: p.amount,
          transactionReference: transactionRef || undefined,
        })),
    };

    const saveOffline = async () => {
      const shopId = localStorage.getItem('billpro_shop_id');
      if (!shopId) throw new Error('No active shop on this device. Please log in again.');
      const cust = customers.find((c) => c.id === selectedCustomerId);
      const offlineRecord = await LocalDbService.saveOfflineInvoice({
        id: billKey,
        shopId,
        invoiceDate: payload.invoiceDate,
        items: payload.items,
        payments: payload.payments,
        totalAmount: roundedTotal,
        customerId: selectedCustomerId || undefined,
        customerName: cust?.name,
      });
      SyncManager.refreshPendingCount().catch(() => {});
      toast.warning('Saved offline', 'No connection — this bill is stored on the device and will sync automatically.');

      return {
        ...offlineRecord,
        invoiceNumber: `OFFLINE-${offlineRecord.id.slice(-6).toUpperCase()}`,
        totalAmount: roundedTotal,
        paidAmount: Math.min(roundedTotal, totalAllocated),
        balanceAmount: remainingBalance,
        customer: cust,
        lines: cart.map((ci) => ({
          itemName: ci.item.name,
          description: ci.note,
          hsnCode: ci.item.hsnCode,
          gstRate: ci.gstRate,
          quantity: ci.quantity,
          unitPrice: ci.unitPrice,
          lineTotal: ci.lineTotal,
        })),
      };
    };

    try {
      let createdInvoice: any;

      if (!navigator.onLine) {
        createdInvoice = await saveOffline();
      } else {
        try {
          createdInvoice = await api.post('/invoices', payload);
        } catch (err: any) {
          // navigator.onLine is true whenever Wi-Fi is up, even with no internet. If the request
          // never got an answer, queue the bill instead of losing the sale. Validation / stock /
          // permission errors (4xx) are NOT queued — the cashier must fix those now.
          if (err instanceof ApiError && err.isNetworkError) {
            createdInvoice = await saveOffline();
          } else {
            throw err;
          }
        }
      }

      posAudio.playSuccessChime();
      setLastInvoice(createdInvoice);
      setIsPaymentModalOpen(false);
      setIsReceiptModalOpen(true);
      clearCart();
      setSelectedCustomerId('');
    } catch (err: any) {
      posAudio.playErrorBuzz();
      toast.error('Bill not issued', err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const TENDER_LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', CREDIT: 'Udhaar', BANK_TRANSFER: 'Bank', CHEQUE: 'Cheque', OTHER: 'Other' };
  const tenderLabel = (m: PaymentMethod) => TENDER_LABEL[m] || m;

  return (
    <DashboardLayout>
      <div className={cn('grid grid-cols-1 gap-4 lg:h-full lg:min-h-0 lg:grid-cols-12 lg:pb-0', cart.length > 0 && 'pb-20')}>
        {/* ─── Left: search, scan, categories, product grid ─── */}
        <section aria-label="Products" className="flex flex-col gap-3 lg:col-span-7 lg:h-full lg:min-h-0">
          <h1 className="sr-only">Billing</h1>
          <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-12">
            <div className="col-span-2 sm:col-span-6">
              <Input
                ref={searchInputRef}
                aria-label="Search products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or SKU"
                icon={<Search />}
                suffix={<kbd>F2</kbd>}
              />
            </div>
            <form onSubmit={handleBarcodeSubmit} className="min-w-0 sm:col-span-5">
              <Input
                ref={barcodeInputRef}
                aria-label="Scan barcode"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Scan barcode"
                icon={<Barcode />}
                suffix={<kbd>F8</kbd>}
                className="font-mono"
              />
            </form>
            <div className="flex justify-end sm:col-span-1">
              <IconButton
                variant="secondary"
                label={soundActive ? 'Mute scanner sounds' : 'Turn on scanner sounds'}
                onClick={toggleSound}
                aria-pressed={soundActive}
              >
                {soundActive ? <Volume2 /> : <VolumeX />}
              </IconButton>
            </div>
          </div>

          {/* Category filter */}
          <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
            {['ALL', ...categories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  aria-pressed={active}
                  className={cn(
                    'h-8 touch:h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-fg'
                      : 'border-border-strong bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg'
                  )}
                >
                  {cat === 'ALL' ? `All items (${items.length})` : cat}
                </button>
              );
            })}
          </div>

          {/* Product grid */}
          <div className="min-h-0 flex-1 overflow-x-hidden lg:overflow-y-auto lg:pr-1">
            {filteredItems.length === 0 ? (
              <Card className="h-full">
                <EmptyState
                  icon={items.length === 0 ? PackageOpen : Search}
                  title={items.length === 0 ? 'No products yet' : 'No matching products'}
                  description={
                    items.length === 0
                      ? 'Add your first product to start billing and tracking stock.'
                      : 'Try a different search term or category.'
                  }
                  action={
                    <Button onClick={() => navigate('/items')}>
                      <Plus /> Add product
                    </Button>
                  }
                />
              </Card>
            ) : (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] sm:gap-3">
                {filteredItems.map((item) => {
                  const stockNum = Number(item.currentStock);
                  const isOutOfStock = stockNum <= 0;
                  const isLow = !isOutOfStock && stockNum <= Number(item.reorderLevel || 0);
                  const mrp = Number(item.mrp) || 0;
                  const price = Number(item.sellingPrice) || 0;
                  const cartLine = cart.find((ci) => ci.item.id === item.id);
                  const qty = cartLine?.quantity || 0;
                  const CategoryIcon = categoryIcon(item.category);
                  const unit = item.unit?.code || 'pcs';

                  return (
                    <li
                      key={item.id}
                      className={cn(
                        'flex flex-col overflow-hidden rounded-card border bg-surface transition-colors',
                        qty > 0 ? 'border-primary ring-1 ring-primary/30' : 'border-border hover:border-border-strong',
                        isOutOfStock && 'opacity-60'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        aria-disabled={isOutOfStock}
                        aria-label={`Add ${item.name}, ${formatCurrency(price)}`}
                        className={cn('group text-left', isOutOfStock && 'cursor-not-allowed')}
                      >
                        <div className={cn('relative flex items-center justify-center bg-surface-2', item.imageUrl ? 'h-20' : 'h-12 sm:h-20')}>
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt=""
                              loading="lazy"
                              width={160}
                              height={80}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <CategoryIcon className="size-6 text-fg-subtle sm:size-8" strokeWidth={1.5} aria-hidden="true" />
                          )}
                          {qty > 0 && (
                            <span className="absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-highlight px-1.5 text-xs font-semibold text-highlight-fg ring-1 ring-black/10 tabular-nums">
                              {qty}
                            </span>
                          )}
                        </div>
                        <div className="px-2.5 pt-2.5 sm:px-3">
                          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5 text-fg group-hover:text-accent">
                            {item.name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                            <span className="text-sm font-semibold text-fg tabular-nums">{formatCurrency(price)}</span>
                            {mrp > price && (
                              <span className="text-xs text-fg-subtle line-through tabular-nums">MRP {formatCurrency(mrp)}</span>
                            )}
                          </div>
                          <p className="text-xs text-fg-subtle">{Number(item.gstRate) || 0}% GST</p>
                        </div>
                      </button>

                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5 pt-2 sm:px-3 sm:pb-3">
                        <Badge variant={isOutOfStock ? 'danger' : isLow ? 'warning' : 'neutral'}>
                          {isOutOfStock ? 'Out of stock' : `${stockNum} ${unit}`}
                        </Badge>
                        {qty > 0 ? (
                          <div className="flex items-center rounded-control border border-primary/40 bg-primary-soft">
                            <IconButton size="sm" label={`Remove one ${item.name}`} onClick={() => updateQuantity(item.id, qty - 1)}>
                              <Minus />
                            </IconButton>
                            <span className="w-6 text-center text-sm font-semibold text-accent tabular-nums" aria-live="polite">
                              {qty}
                            </span>
                            <IconButton size="sm" label={`Add one more ${item.name}`} onClick={() => updateQuantity(item.id, qty + 1)}>
                              <Plus />
                            </IconButton>
                          </div>
                        ) : (
                          <Button size="sm" onClick={() => addToCart(item)} aria-disabled={isOutOfStock} aria-label={`Add ${item.name}`}>
                            <Plus /> Add
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* ─── Right: current bill ─── */}
        <section
          ref={billSectionRef}
          id="current-bill"
          aria-label="Current bill"
          className="flex scroll-mt-3 flex-col rounded-card border border-border bg-surface shadow-sm lg:sticky lg:top-0 lg:col-span-5 lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-hidden"
        >
          <div className="space-y-3 border-b border-border p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
                <ShoppingBag className="size-5 text-fg-subtle" aria-hidden="true" />
                Current bill
                <Badge variant="highlight">{cart.length} {cart.length === 1 ? 'item' : 'items'}</Badge>
              </h2>
              {cart.length > 0 && (
                <div className="flex items-center gap-1">
                  <Button variant="secondary" size="sm" onClick={handleHoldCart} title="Hold this bill (F4)">
                    <PauseCircle /> Hold <kbd className="ml-1 hidden sm:inline-flex">F4</kbd>
                  </Button>
                  <IconButton variant="danger-ghost" label="Clear bill" onClick={() => setConfirmClear(true)}>
                    <Trash2 />
                  </IconButton>
                </div>
              )}
            </div>

            {heldCarts.length > 0 && (
              <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Held bills">
                {heldCarts.map((h) => (
                  <Button key={h.id} variant="secondary" size="sm" onClick={() => handleRecallCart(h.id)}>
                    <PlayCircle /> {h.name}
                  </Button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <CustomerPicker
                customers={customers}
                selectedId={selectedCustomerId}
                onSelect={handlePickCustomer}
                onCreateNew={openNewCustomer}
                openRef={customerPickerOpenRef}
              />
              <IconButton label="Add new customer" variant="secondary" onClick={() => openNewCustomer('')}>
                <UserPlus />
              </IconButton>
            </div>
          </div>

          {/* Lines */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {cart.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="No items in this bill"
                description="Scan a barcode or pick products from the list."
              />
            ) : (
              <ul className="divide-y divide-border">
                {cart.map((ci) => (
                  <li key={ci.item.id} className="px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
                    <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                      <p className="line-clamp-2 text-sm font-medium text-fg">{ci.item.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
                        {!canEditPrice ? (
                          <span className="tabular-nums">{formatCurrency(ci.unitPrice)}</span>
                        ) : editingPriceId === ci.item.id ? (
                          <span className="inline-flex items-center gap-1">
                            <label htmlFor={`price-${ci.item.id}`} className="sr-only">
                              Price for {ci.item.name}
                            </label>
                            <input
                              id={`price-${ci.item.id}`}
                              type="number"
                              min={0}
                              step="0.01"
                              autoFocus
                              value={priceDraft}
                              onChange={(e) => setPriceDraft(e.target.value)}
                              onBlur={() => commitEditPrice(ci.item.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEditPrice(ci.item.id);
                                if (e.key === 'Escape') {
                                  e.stopPropagation();
                                  setEditingPriceId(null);
                                  setPriceDraft('');
                                }
                              }}
                              className="h-7 w-20 rounded-control border border-primary bg-surface px-2 font-mono text-xs text-fg focus:outline-none focus:ring-2 focus:ring-ring/40"
                            />
                            <IconButton
                              size="sm"
                              label="Save price"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => commitEditPrice(ci.item.id)}
                            >
                              <Check />
                            </IconButton>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => beginEditPrice(ci)}
                            className="inline-flex items-center gap-1 rounded tabular-nums hover:text-accent"
                            title="Change price for this bill only"
                          >
                            {formatCurrency(ci.unitPrice)}
                            {ci.unitPrice !== Number(ci.item.sellingPrice) && (
                              <span className="line-through">{formatCurrency(ci.item.sellingPrice)}</span>
                            )}
                            <Pencil className="size-3" aria-hidden="true" />
                          </button>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{ci.gstRate}% GST</span>
                        {ci.discountAmount > 0 && <span className="text-success">−{formatCurrency(ci.discountAmount)} off</span>}
                      </div>
                    </div>

                    <div className="flex items-center rounded-control border border-border-strong">
                      <IconButton size="sm" className="size-9 sm:size-8" label={`Decrease ${ci.item.name}`} onClick={() => updateQuantity(ci.item.id, ci.quantity - 1)}>
                        <Minus />
                      </IconButton>
                      <span className="w-7 text-center text-sm font-semibold text-fg tabular-nums">{ci.quantity}</span>
                      <IconButton size="sm" className="size-9 sm:size-8" label={`Increase ${ci.item.name}`} onClick={() => updateQuantity(ci.item.id, ci.quantity + 1)}>
                        <Plus />
                      </IconButton>
                    </div>

                    <div className="ml-auto text-right text-sm font-semibold text-fg tabular-nums sm:ml-0 sm:w-24">{formatCurrency(ci.lineTotal)}</div>
                    <IconButton size="sm" className="size-9 sm:size-8" variant="danger-ghost" label={`Remove ${ci.item.name}`} onClick={() => removeFromCart(ci.item.id)}>
                      <X />
                    </IconButton>
                    </div>

                    {/* Line details printed on the bill: IMEI, model no., serial no., warranty… */}
                    {noteEditingId === ci.item.id ? (
                      <div className="mt-2">
                        <label htmlFor={`note-${ci.item.id}`} className="sr-only">
                          Details for {ci.item.name}
                        </label>
                        <textarea
                          id={`note-${ci.item.id}`}
                          autoFocus
                          rows={2}
                          maxLength={500}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              commitNote(ci.item.id);
                            }
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setNoteEditingId(null);
                              setNoteDraft('');
                            }
                          }}
                          placeholder="IMEI, model no., serial no., warranty…"
                          className={cn(controlClass, 'border-border-strong px-3 py-2')}
                        />
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-fg-subtle">Printed on the bill · Shift + Enter for a new line</span>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setNoteEditingId(null);
                                setNoteDraft('');
                              }}
                            >
                              Cancel
                            </Button>
                            <Button size="sm" onClick={() => commitNote(ci.item.id)}>
                              Save
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : ci.note ? (
                      <button
                        type="button"
                        onClick={() => beginEditNote(ci)}
                        title="Edit details"
                        className="mt-2 flex w-full items-start gap-2 rounded-control border border-dashed border-border-strong bg-surface-2/60 px-2.5 py-1.5 text-left text-xs text-fg-muted transition-colors hover:border-primary"
                      >
                        <NotebookPen className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                        <span className="min-w-0 whitespace-pre-line break-words">{ci.note}</span>
                        <span className="sr-only">(edit details)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => beginEditNote(ci)}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded text-xs font-medium text-accent hover:underline"
                      >
                        <NotebookPen className="size-3.5" aria-hidden="true" />
                        Add details (IMEI, model, serial no.)
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Totals + checkout */}
          <div className="space-y-1.5 border-t border-border bg-surface-2/50 p-3 text-sm sm:p-4">
            <div className="flex justify-between text-fg-muted">
              <span>Taxable value</span>
              <span className="tabular-nums">{formatCurrency(totalTaxable)}</span>
            </div>
            <div className="flex justify-between text-fg-muted">
              <span>GST ({isInterstate ? 'IGST' : 'CGST + SGST'})</span>
              <span className="tabular-nums">{formatCurrency(totalTax)}</span>
            </div>
            {roundOff !== 0 && (
              <div className="flex justify-between text-fg-muted">
                <span>Round-off</span>
                <span className="tabular-nums">{roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-border pt-2">
              <span className="font-semibold text-fg">Total payable</span>
              <span className="text-xl font-semibold text-fg tabular-nums">{formatCurrency(roundedTotal)}</span>
            </div>
            <Button size="lg" className="mt-2 w-full" disabled={cart.length === 0} onClick={handleOpenCheckout}>
              <CreditCard /> Collect payment
              <kbd className="ml-auto border-primary-fg/30 bg-transparent text-primary-fg">F9</kbd>
            </Button>
          </div>
        </section>
      </div>

      {/* Mobile: sticky bill summary so the cart is always one tap away */}
      {cart.length > 0 && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-border bg-surface px-3 pt-3 shadow-[0_-4px_12px_rgb(0_0_0/0.08)] lg:hidden">
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-xs text-fg-subtle">
              {cart.length} {cart.length === 1 ? 'item' : 'items'}
            </p>
            <p className="truncate text-lg font-semibold text-fg tabular-nums">{formatCurrency(roundedTotal)}</p>
          </div>
          <Button
            variant="secondary"
            onClick={() => billSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <ShoppingBag /> View bill
          </Button>
          <Button onClick={handleOpenCheckout}>
            <CreditCard /> Pay
          </Button>
        </div>
      )}

      {/* Clear bill confirmation */}
      <ConfirmDialog
        isOpen={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          clearCart();
          setConfirmClear(false);
        }}
        title="Clear this bill?"
        confirmLabel="Clear bill"
        message={`All ${cart.length} item(s) will be removed from the current bill.`}
      />

      {/* Quick add customer */}
      <Modal isOpen={isQuickCustomerOpen} onClose={() => setIsQuickCustomerOpen(false)} title="New customer" maxWidth="md">
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <Input
            label="Customer name"
            placeholder="Full name"
            value={newCustName}
            onChange={(e) => setNewCustName(e.target.value)}
            required
            autoFocus
          />
          <Input
            label="Mobile number"
            type="tel"
            inputMode="numeric"
            placeholder="10-digit mobile"
            value={newCustPhone}
            onChange={(e) => setNewCustPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
          <Textarea
            label="Address"
            hint="Optional — printed in Bill To on the invoice."
            rows={2}
            maxLength={500}
            placeholder="House / shop no., street, area, city, PIN"
            value={newCustAddress}
            onChange={(e) => setNewCustAddress(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setIsQuickCustomerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSavingCustomer}>
              Save and add to bill
            </Button>
          </div>
        </form>
      </Modal>

      {/* Checkout */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title="Collect payment"
        maxWidth="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsPaymentModalOpen(false)}>
              Back to bill
            </Button>
            <Button onClick={handlePostInvoice} isLoading={isSubmitting}>
              <CheckCircle2 /> Issue bill
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-card border border-border bg-surface-2 p-3">
              <p className="text-xs font-medium text-fg-muted">Total payable</p>
              <p className="text-xl font-semibold text-fg tabular-nums sm:text-2xl">{formatCurrency(roundedTotal)}</p>
            </div>
            <div
              className={cn(
                'rounded-card border p-3',
                remainingBalance > 0 ? 'border-warning/30 bg-warning-soft' : 'border-success/30 bg-success-soft'
              )}
            >
              <p className="text-xs font-medium text-fg-muted">Balance due</p>
              <p className={cn('text-xl font-semibold tabular-nums sm:text-2xl', remainingBalance > 0 ? 'text-warning' : 'text-success')}>
                {formatCurrency(remainingBalance)}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-fg">Payment method</p>
            <Tabs
              label="Payment method"
              fullWidth
              value={activePaymentTab}
              onChange={(m) => handleSelectPaymentMethod(m)}
              items={(['CASH', 'UPI', 'CARD', 'CREDIT'] as PaymentMethod[]).map((m) => ({
                value: m,
                label: tenderLabel(m),
                icon: m === 'CASH' ? Banknote : m === 'UPI' ? Smartphone : m === 'CARD' ? CreditCard : BookUser,
              }))}
            />
          </div>

          {activePaymentTab === 'UPI' && (
            <div className="flex gap-3 rounded-card border border-info/30 bg-info-soft p-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
              <p className="text-fg">
                Ask the customer to pay <strong className="tabular-nums">{formatCurrency(roundedTotal)}</strong> to your
                shop's UPI ID, check the payment on your UPI app, then enter the UPI reference number below.
              </p>
            </div>
          )}
          {activePaymentTab === 'CREDIT' && (
            <div className="flex gap-3 rounded-card border border-warning/30 bg-warning-soft p-3 text-sm">
              <BookUser className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p className="text-fg">
                The unpaid amount is added to the customer's udhaar ledger. A registered customer must be selected.
              </p>
            </div>
          )}

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium text-fg">Amounts</legend>
              <Button variant="link" size="sm" onClick={() => handleAddSplitPayment('CASH')}>
                <Plus /> Split payment
              </Button>
            </div>
            {splitPayments.map((p, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-20 shrink-0 text-sm text-fg-muted sm:w-28">{tenderLabel(p.method)}</span>
                <label htmlFor={`tender-${idx}`} className="sr-only">
                  {tenderLabel(p.method)} amount
                </label>
                <NumberInput
                  id={`tender-${idx}`}
                  value={p.amount}
                  onChange={(e) => handleUpdateSplitAmount(idx, Number(e.target.value))}
                  className={cn(controlClass, 'h-10 border-border-strong px-3 text-right font-mono')}
                  placeholder="0.00"
                />
                {splitPayments.length > 1 && (
                  <IconButton variant="danger-ghost" label={`Remove ${tenderLabel(p.method)} amount`} onClick={() => handleRemoveSplitPayment(idx)}>
                    <Trash2 />
                  </IconButton>
                )}
              </div>
            ))}
          </fieldset>

          <Input
            label={activePaymentTab === 'UPI' ? 'UPI reference number' : 'Reference / note'}
            hint={activePaymentTab === 'UPI' ? '12-digit UTR shown in the customer\'s UPI app.' : 'Optional.'}
            value={transactionRef}
            onChange={(e) => setTransactionRef(e.target.value)}
            placeholder={activePaymentTab === 'UPI' ? 'e.g. 412345678901' : 'Optional'}
          />
        </div>
      </Modal>

      {/* Receipt */}
      <Modal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        title="Bill issued"
        description={lastInvoice?.invoiceNumber ? `Invoice ${lastInvoice.invoiceNumber}` : undefined}
        maxWidth={printerWidth === 'a4' ? '4xl' : 'md'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsReceiptModalOpen(false)}>
              New bill
            </Button>
            <BillPdfButtons invoice={lastInvoice} shop={shop} format={printerWidth} mono={printColor === 'mono'} />
            <Button onClick={() => window.print()}>
              <Printer /> Print
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap justify-center gap-2">
            <Tabs
              label="Print format"
              value={printerWidth}
              onChange={setPrinterWidth}
              items={[
                { value: '3inch', label: '80 mm thermal' },
                { value: '2inch', label: '58 mm thermal' },
                { value: 'a4', label: 'A4 invoice' },
              ]}
            />
            {printerWidth === 'a4' && (
              <Tabs
                label="Print colour"
                value={printColor}
                onChange={setPrintColor}
                items={[
                  { value: 'color', label: 'Colour' },
                  { value: 'mono', label: 'Black & white' },
                ]}
              />
            )}
          </div>
          {/* On-screen preview only. The copy that is actually printed lives in <PrintPortal> below. */}
          <div className={cn('rounded-card bg-surface-2 p-4', printerWidth === 'a4' && 'max-h-[60vh] overflow-auto')}>
            <BillDocument invoice={lastInvoice} shop={shop} format={printerWidth} mono={printColor === 'mono'} />
          </div>
        </div>
      </Modal>

      {isReceiptModalOpen && lastInvoice && (
        <PrintPortal format={printerWidth}>
          <BillDocument invoice={lastInvoice} shop={shop} format={printerWidth} mono={printColor === 'mono'} forPrint />
        </PrintPortal>
      )}
    </DashboardLayout>
  );
}
