import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export type ShopMarketplace = 'aliexpress' | 'daraz' | 'amazon';
export type ShopRegion = 'bangladesh' | 'international' | 'both';
export type ShopCurrency = 'BDT' | 'USD' | 'EUR' | 'GBP';
export type ShopProductStatus = 'active' | 'draft' | 'unavailable';

export interface ShopProduct {
  id: string;
  title: string;
  description: string;
  marketplace: ShopMarketplace;
  region: ShopRegion;
  category: string;
  productUrl: string;
  affiliateUrl: string;
  imageUrl: string;
  priceAmount: number | null;
  originalPriceAmount: number | null;
  currency: ShopCurrency;
  rating: number | null;
  reviewCount: number | null;
  featured: boolean;
  status: ShopProductStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ShopProductInput {
  title: string;
  description: string;
  marketplace: ShopMarketplace;
  region: ShopRegion;
  category: string;
  productUrl: string;
  affiliateUrl: string;
  imageUrl: string;
  priceAmount: number | null;
  originalPriceAmount: number | null;
  currency: ShopCurrency;
  rating: number | null;
  reviewCount: number | null;
  featured: boolean;
  status: ShopProductStatus;
}

export const SHOP_COLLECTION = 'shopProducts';

export const MARKETPLACE_META: Record<
  ShopMarketplace,
  {
    label: string;
    shortLabel: string;
    storefrontUrl: string;
    regionNote: string;
    allowedHosts: string[];
  }
> = {
  aliexpress: {
    label: 'AliExpress',
    shortLabel: 'AliExpress',
    storefrontUrl: 'https://www.aliexpress.com/',
    regionNote: 'International shipping (ships to Bangladesh & worldwide)',
    allowedHosts: ['aliexpress.com', 'aliexpress.us', 'aliexpress.ru', 's.click.aliexpress.com'],
  },
  daraz: {
    label: 'Daraz',
    shortLabel: 'Daraz',
    storefrontUrl: 'https://www.daraz.com.bd/',
    regionNote: 'Bangladesh nationwide delivery',
    allowedHosts: ['daraz.com.bd', 'daraz.pk', 'daraz.lk', 'daraz.com.np', 'click.daraz.com.bd', 's.daraz.com.bd'],
  },
  amazon: {
    label: 'Amazon',
    shortLabel: 'Amazon',
    storefrontUrl: 'https://www.amazon.com/',
    regionNote: 'International marketplace',
    allowedHosts: [
      'amazon.com',
      'amazon.co.uk',
      'amazon.de',
      'amazon.ca',
      'amazon.in',
      'amazon.ae',
      'amazon.sg',
      'amazon.com.au',
      'amazon.co.jp',
      'amzn.to',
      'a.co',
    ],
  },
};

export const REGION_LABELS: Record<ShopRegion, string> = {
  bangladesh: 'Bangladesh',
  international: 'International',
  both: 'Bangladesh & International',
};

export const CURRENCY_SYMBOLS: Record<ShopCurrency, string> = {
  BDT: '৳',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const PRESET_CATEGORIES = [
  'Electronics',
  'Fashion',
  'Home & Living',
  'Gaming',
  'Audio & Tech',
  'Watches & Jewelry',
  'Beauty & Care',
  'Books & Collectibles',
  'Accessories',
  'Sports & Outdoors',
];

function generateProductId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `PRD-${hex}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return 0;
}

export function isValidHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 1000) return false;
  if (/\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isMarketplaceUrlMatch(raw: string, marketplace: ShopMarketplace): boolean {
  if (!isValidHttpsUrl(raw)) return false;
  try {
    const host = new URL(raw.trim()).hostname.toLowerCase();
    const allowed = MARKETPLACE_META[marketplace].allowedHosts;
    return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function computeDiscountPercent(
  priceAmount: number | null,
  originalPriceAmount: number | null,
): number | null {
  if (
    priceAmount === null ||
    originalPriceAmount === null ||
    !Number.isFinite(priceAmount) ||
    !Number.isFinite(originalPriceAmount) ||
    originalPriceAmount <= 0 ||
    priceAmount >= originalPriceAmount
  ) {
    return null;
  }
  const pct = Math.round(((originalPriceAmount - priceAmount) / originalPriceAmount) * 100);
  return pct > 0 && pct <= 99 ? pct : null;
}

export function formatProductPrice(amount: number | null, currency: ShopCurrency): string | null {
  if (amount === null || !Number.isFinite(amount) || amount < 0) return null;
  const symbol = CURRENCY_SYMBOLS[currency];
  const hasDecimals = Math.abs(amount - Math.round(amount)) > 0.001;
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return `${symbol}${formatted}`;
}

export function validateProductInput(input: ShopProductInput): string | null {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 140) {
    return 'Product name must be between 2 and 140 characters.';
  }
  if (input.description.trim().length > 600) {
    return 'Description cannot exceed 600 characters.';
  }
  const category = input.category.trim();
  if (category.length < 2 || category.length > 50) {
    return 'Category must be between 2 and 50 characters.';
  }
  if (!isValidHttpsUrl(input.productUrl)) {
    return 'Original product URL must be a valid HTTPS link.';
  }
  if (!isMarketplaceUrlMatch(input.productUrl, input.marketplace)) {
    const label = MARKETPLACE_META[input.marketplace].label;
    return `Original product URL must point to an official ${label} domain.`;
  }
  if (input.affiliateUrl.trim() !== '' && !isValidHttpsUrl(input.affiliateUrl)) {
    return 'Affiliate tracking link must be a valid HTTPS URL (or leave it empty).';
  }
  if (input.imageUrl.trim() !== '' && !isValidHttpsUrl(input.imageUrl)) {
    return 'Product image URL must be a valid HTTPS URL (or leave it empty).';
  }
  if (
    input.priceAmount !== null &&
    (!Number.isFinite(input.priceAmount) || input.priceAmount < 0 || input.priceAmount > 10000000)
  ) {
    return 'Price must be a valid non-negative number.';
  }
  if (
    input.originalPriceAmount !== null &&
    (!Number.isFinite(input.originalPriceAmount) ||
      input.originalPriceAmount < 0 ||
      input.originalPriceAmount > 10000000)
  ) {
    return 'Original price must be a valid non-negative number.';
  }
  if (input.rating !== null && (!Number.isFinite(input.rating) || input.rating < 0 || input.rating > 5)) {
    return 'Rating must be between 0 and 5.';
  }
  if (
    input.reviewCount !== null &&
    (!Number.isInteger(input.reviewCount) || input.reviewCount < 0 || input.reviewCount > 10000000)
  ) {
    return 'Review count must be a non-negative whole number.';
  }
  return null;
}

function mapDocToProduct(id: string, data: Record<string, unknown>): ShopProduct {
  return {
    id,
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    marketplace: (['aliexpress', 'daraz', 'amazon'].includes(String(data.marketplace))
      ? String(data.marketplace)
      : 'aliexpress') as ShopMarketplace,
    region: (['bangladesh', 'international', 'both'].includes(String(data.region))
      ? String(data.region)
      : 'international') as ShopRegion,
    category: String(data.category ?? 'General'),
    productUrl: String(data.productUrl ?? ''),
    affiliateUrl: String(data.affiliateUrl ?? ''),
    imageUrl: String(data.imageUrl ?? ''),
    priceAmount: typeof data.priceAmount === 'number' ? data.priceAmount : null,
    originalPriceAmount: typeof data.originalPriceAmount === 'number' ? data.originalPriceAmount : null,
    currency: (['BDT', 'USD', 'EUR', 'GBP'].includes(String(data.currency))
      ? String(data.currency)
      : 'USD') as ShopCurrency,
    rating: typeof data.rating === 'number' ? data.rating : null,
    reviewCount: typeof data.reviewCount === 'number' ? data.reviewCount : null,
    featured: Boolean(data.featured),
    status: (['active', 'draft', 'unavailable'].includes(String(data.status))
      ? String(data.status)
      : 'draft') as ShopProductStatus,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function sanitizePayload(input: ShopProductInput) {
  return {
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 600),
    marketplace: input.marketplace,
    region: input.region,
    category: input.category.trim().slice(0, 50),
    productUrl: input.productUrl.trim(),
    affiliateUrl: input.affiliateUrl.trim(),
    imageUrl: input.imageUrl.trim(),
    priceAmount: input.priceAmount === null ? null : Math.round(input.priceAmount * 100) / 100,
    originalPriceAmount:
      input.originalPriceAmount === null ? null : Math.round(input.originalPriceAmount * 100) / 100,
    currency: input.currency,
    rating: input.rating === null ? null : Math.round(input.rating * 10) / 10,
    reviewCount: input.reviewCount === null ? null : Math.floor(input.reviewCount),
    featured: Boolean(input.featured),
    status: input.status,
  };
}

/**
 * Public catalog fetch: queries strictly status == 'active' with limit(100),
 * matching the Firestore Security Rules list gate.
 */
export async function fetchActiveShopProducts(): Promise<ShopProduct[]> {
  try {
    const q = query(
      collection(db, SHOP_COLLECTION),
      where('status', '==', 'active'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToProduct(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => Number(b.featured) - Number(a.featured) || b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SHOP_COLLECTION);
  }
}

/**
 * Admin catalog fetch: retrieves active, draft, and unavailable listings (up to 200).
 */
export async function fetchAllShopProductsForAdmin(): Promise<ShopProduct[]> {
  try {
    const q = query(collection(db, SHOP_COLLECTION), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToProduct(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SHOP_COLLECTION);
  }
}

export async function createShopProduct(input: ShopProductInput): Promise<string> {
  const err = validateProductInput(input);
  if (err) throw new Error(err);

  const id = generateProductId();
  const payload = {
    id,
    ...sanitizePayload(input),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, SHOP_COLLECTION, id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${SHOP_COLLECTION}/${id}`);
  }
}

export async function updateShopProduct(id: string, input: ShopProductInput): Promise<void> {
  const err = validateProductInput(input);
  if (err) throw new Error(err);

  const payload = {
    ...sanitizePayload(input),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, SHOP_COLLECTION, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${SHOP_COLLECTION}/${id}`);
  }
}

export async function deleteShopProduct(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, SHOP_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${SHOP_COLLECTION}/${id}`);
  }
}
