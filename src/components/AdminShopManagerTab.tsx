import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  computeDiscountPercent,
  createShopProduct,
  deleteShopProduct,
  fetchAllShopProductsForAdmin,
  formatProductPrice,
  MARKETPLACE_META,
  PRESET_CATEGORIES,
  REGION_LABELS,
  updateShopProduct,
  validateProductInput,
  type ShopCurrency,
  type ShopMarketplace,
  type ShopProduct,
  type ShopProductInput,
  type ShopProductStatus,
  type ShopRegion,
} from '../services/shopService';

interface AdminShopManagerTabProps {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const EMPTY_FORM: ShopProductInput = {
  title: '',
  description: '',
  marketplace: 'aliexpress',
  region: 'international',
  category: 'Electronics',
  productUrl: '',
  affiliateUrl: '',
  imageUrl: '',
  priceAmount: null,
  originalPriceAmount: null,
  currency: 'USD',
  rating: null,
  reviewCount: null,
  featured: false,
  status: 'active',
};

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function AdminShopManagerTab({ onSuccess, onError }: AdminShopManagerTabProps) {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [mpFilter, setMpFilter] = useState<'all' | ShopMarketplace>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ShopProductInput>(EMPTY_FORM);
  const [priceStr, setPriceStr] = useState('');
  const [origPriceStr, setOrigPriceStr] = useState('');
  const [ratingStr, setRatingStr] = useState('');
  const [reviewsStr, setReviewsStr] = useState('');
  const [localError, setLocalError] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllShopProductsForAdmin();
      setProducts(list);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to load shop products.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setPriceStr('');
    setOrigPriceStr('');
    setRatingStr('');
    setReviewsStr('');
    setLocalError('');
    setFormOpen(true);
  };

  const openEditForm = (p: ShopProduct) => {
    setEditingId(p.id);
    setForm({
      title: p.title,
      description: p.description,
      marketplace: p.marketplace,
      region: p.region,
      category: p.category,
      productUrl: p.productUrl,
      affiliateUrl: p.affiliateUrl,
      imageUrl: p.imageUrl,
      priceAmount: p.priceAmount,
      originalPriceAmount: p.originalPriceAmount,
      currency: p.currency,
      rating: p.rating,
      reviewCount: p.reviewCount,
      featured: p.featured,
      status: p.status,
    });
    setPriceStr(p.priceAmount === null ? '' : String(p.priceAmount));
    setOrigPriceStr(p.originalPriceAmount === null ? '' : String(p.originalPriceAmount));
    setRatingStr(p.rating === null ? '' : String(p.rating));
    setReviewsStr(p.reviewCount === null ? '' : String(p.reviewCount));
    setLocalError('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setLocalError('');
  };

  const handleMarketplaceChange = (nextMp: ShopMarketplace) => {
    setForm((prev) => ({
      ...prev,
      marketplace: nextMp,
      currency: !editingId && nextMp === 'daraz' ? 'BDT' : !editingId && prev.currency === 'BDT' && nextMp !== 'daraz' ? 'USD' : prev.currency,
      region: !editingId && nextMp === 'daraz' ? 'bangladesh' : !editingId && prev.region === 'bangladesh' && nextMp !== 'daraz' ? 'international' : prev.region,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');

    const payload: ShopProductInput = {
      ...form,
      priceAmount: parseOptionalNumber(priceStr),
      originalPriceAmount: parseOptionalNumber(origPriceStr),
      rating: parseOptionalNumber(ratingStr),
      reviewCount: parseOptionalNumber(reviewsStr),
    };

    const validationErr = validateProductInput(payload);
    if (validationErr) {
      setLocalError(validationErr);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateShopProduct(editingId, payload);
        onSuccess(`Updated product "${payload.title.trim()}".`);
      } else {
        await createShopProduct(payload);
        onSuccess(`Added product "${payload.title.trim()}" to the Shop.`);
      }
      closeForm();
      await loadProducts();
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: ShopProduct) => {
    setBusyId(p.id);
    try {
      await deleteShopProduct(p.id);
      setConfirmDeleteId(null);
      onSuccess(`Deleted "${p.title}" from the Shop.`);
      await loadProducts();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to delete product.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickStatus = async (p: ShopProduct, nextStatus: ShopProductStatus) => {
    setBusyId(p.id);
    try {
      await updateShopProduct(p.id, {
        title: p.title,
        description: p.description,
        marketplace: p.marketplace,
        region: p.region,
        category: p.category,
        productUrl: p.productUrl,
        affiliateUrl: p.affiliateUrl,
        imageUrl: p.imageUrl,
        priceAmount: p.priceAmount,
        originalPriceAmount: p.originalPriceAmount,
        currency: p.currency,
        rating: p.rating,
        reviewCount: p.reviewCount,
        featured: p.featured,
        status: nextStatus,
      });
      onSuccess(`Marked "${p.title}" as ${nextStatus}.`);
      await loadProducts();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (mpFilter !== 'all' && p.marketplace !== mpFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.productUrl.toLowerCase().includes(q)
      );
    });
  }, [products, mpFilter, searchQuery]);

  const counts = useMemo(() => {
    const active = products.filter((p) => p.status === 'active').length;
    const ali = products.filter((p) => p.marketplace === 'aliexpress').length;
    const daraz = products.filter((p) => p.marketplace === 'daraz').length;
    const amz = products.filter((p) => p.marketplace === 'amazon').length;
    return { total: products.length, active, ali, daraz, amz };
  }, [products]);

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#4a1c21] bg-[#120709] p-4 sm:p-5">
        <div>
          <h3 className="flex items-center gap-2 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em] text-white">
            <ShoppingBag className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
            <span>Shop Catalog Manager</span>
          </h3>
          <p className="mt-1 text-xs text-[#b8aaa5] tabular-nums">
            {counts.active} active / {counts.total} total · AliExpress: {counts.ali} · Daraz:{' '}
            {counts.daraz} · Amazon: {counts.amz}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadProducts()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#441d21] bg-[#180a0c] px-3 text-xs font-semibold tracking-[0.08em] text-[#d9cbc6] hover:border-[#c81e28] hover:text-white cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Reload</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#e01b24] bg-[#7f1119] px-4 text-xs font-bold tracking-[0.1em] text-white hover:bg-[#a61621] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Product Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 border border-[#6e2128] bg-[#100608] p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#34161a] pb-3">
            <h4 className="font-[family-name:var(--font-display)] text-sm font-bold tracking-[0.1em] text-white">
              {editingId ? 'Edit Product Listing' : 'Add Verified Marketplace Product'}
            </h4>
            <button
              type="button"
              onClick={closeForm}
              className="text-xs text-[#bfb0aa] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-[#b5a5a0]">
            Enter real data copied from official AliExpress, Daraz, or Amazon listings. Leave price, original price, rating, or review count blank if unavailable—nothing will be fabricated.
          </p>

          {localError && (
            <div
              role="alert"
              className="border border-[#8a1e27] bg-[#24090d] px-3.5 py-2.5 text-xs text-[#ff9da3]"
            >
              {localError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc] sm:col-span-2 lg:col-span-2">
              <span>Product Name *</span>
              <input
                type="text"
                required
                maxLength={140}
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g., Anker Soundcore Q20i Wireless Headphones"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Marketplace *</span>
              <select
                value={form.marketplace}
                onChange={(e) => handleMarketplaceChange(e.target.value as ShopMarketplace)}
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              >
                <option value="aliexpress">AliExpress</option>
                <option value="daraz">Daraz</option>
                <option value="amazon">Amazon</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Region / Shipping *</span>
              <select
                value={form.region}
                onChange={(e) => setForm((p) => ({ ...p, region: e.target.value as ShopRegion }))}
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              >
                <option value="bangladesh">Bangladesh</option>
                <option value="international">International</option>
                <option value="both">Bangladesh &amp; International</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Category *</span>
              <input
                type="text"
                required
                list="shop-category-presets"
                maxLength={50}
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="Electronics"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              />
              <datalist id="shop-category-presets">
                {PRESET_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Status *</span>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as ShopProductStatus }))
                }
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              >
                <option value="active">Active (Visible in Shop)</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="unavailable">Unavailable (Hidden)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc] sm:col-span-2 lg:col-span-3">
              <span>Original Marketplace Product URL * (HTTPS)</span>
              <input
                type="url"
                required
                value={form.productUrl}
                onChange={(e) => setForm((p) => ({ ...p, productUrl: e.target.value }))}
                placeholder={`https://www.${form.marketplace === 'daraz' ? 'daraz.com.bd' : form.marketplace === 'amazon' ? 'amazon.com' : 'aliexpress.com'}/...`}
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 font-mono text-xs text-white focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc] sm:col-span-2 lg:col-span-3">
              <span>Affiliate Tracking Link (optional HTTPS — overrides View Product destination)</span>
              <input
                type="url"
                value={form.affiliateUrl}
                onChange={(e) => setForm((p) => ({ ...p, affiliateUrl: e.target.value }))}
                placeholder="https://s.click.aliexpress.com/... or https://amzn.to/..."
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 font-mono text-xs text-white focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc] sm:col-span-2 lg:col-span-3">
              <span>Product Image URL (optional HTTPS)</span>
              <input
                type="url"
                value={form.imageUrl}
                onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                placeholder="https://..."
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 font-mono text-xs text-white focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Price (optional)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                placeholder="Leave blank if unknown"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white tabular-nums focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Original Price (for discount %, optional)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={origPriceStr}
                onChange={(e) => setOrigPriceStr(e.target.value)}
                placeholder="Leave blank if no discount"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white tabular-nums focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Currency</span>
              <select
                value={form.currency}
                onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value as ShopCurrency }))}
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              >
                <option value="BDT">BDT (৳)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Rating (0–5, optional)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="5"
                value={ratingStr}
                onChange={(e) => setRatingStr(e.target.value)}
                placeholder="e.g., 4.7"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white tabular-nums focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc]">
              <span>Review Count (optional)</span>
              <input
                type="number"
                step="1"
                min="0"
                value={reviewsStr}
                onChange={(e) => setReviewsStr(e.target.value)}
                placeholder="e.g., 1240"
                className="min-h-[40px] border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white tabular-nums focus:border-[#c81e28] focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-2.5 self-end pb-2 text-xs text-[#e5d8d3] cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm((p) => ({ ...p, featured: e.target.checked }))}
                className="h-4 w-4 accent-[#c9202a]"
              />
              <span>Pin as Featured Product</span>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#cfc1bc] sm:col-span-2 lg:col-span-3">
              <span>Short Description (optional, max 600 chars)</span>
              <textarea
                rows={3}
                maxLength={600}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Key specifications, shipping highlights, or warranty info from the marketplace listing."
                className="border border-[#4a1e23] bg-[#060304] px-3 py-2 text-sm text-white focus:border-[#c81e28] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#34161a] pt-4">
            <button
              type="button"
              onClick={closeForm}
              className="min-h-[40px] border border-[#441d21] px-4 text-xs font-semibold text-[#d4c6c1] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] border border-[#e01b24] bg-[#7f1119] px-6 text-xs font-bold tracking-[0.12em] text-white hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Product'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(['all', 'aliexpress', 'daraz', 'amazon'] as const).map((mp) => (
            <button
              key={mp}
              type="button"
              onClick={() => setMpFilter(mp)}
              className={`border px-3 py-1.5 text-xs font-medium tracking-[0.06em] cursor-pointer ${
                mpFilter === mp
                  ? 'border-[#c81e28] bg-[#2a0c10] text-white'
                  : 'border-[#38181c] bg-[#110708] text-[#b9ada7] hover:text-white'
              }`}
            >
              {mp === 'all' ? 'All' : MARKETPLACE_META[mp].label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search products or category..."
          className="min-h-[38px] w-full border border-[#441d21] bg-[#060304] px-3 text-xs text-white focus:border-[#c81e28] focus:outline-none sm:w-64"
        />
      </div>

      {/* Product Rows */}
      {loading ? (
        <p className="py-10 text-center text-sm text-[#a69893]">Loading shop catalog...</p>
      ) : filteredProducts.length === 0 ? (
        <div className="border border-[#38171b] bg-[#0d0607] px-5 py-12 text-center">
          <Package className="mx-auto h-8 w-8 text-[#8f666a]" aria-hidden="true" />
          <p className="mt-3 text-sm text-[#c9bbb6]">
            {products.length === 0
              ? 'No shop products added yet. Click "Add Product" to publish verified AliExpress, Daraz, or Amazon listings.'
              : 'No products match the selected filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProducts.map((p) => {
            const mp = MARKETPLACE_META[p.marketplace];
            const formattedPrice = formatProductPrice(p.priceAmount, p.currency);
            const discount = computeDiscountPercent(p.priceAmount, p.originalPriceAmount);
            return (
              <div
                key={p.id}
                className="flex flex-col gap-4 border border-[#3d191e] bg-[#100607] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden border border-[#36161a] bg-[#070304]">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-5 w-5 text-[#7a5d60]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#e04850]">{mp.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#bfb0ab]">{p.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#a89a95]">{REGION_LABELS[p.region]}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold capitalize ${
                          p.status === 'active'
                            ? 'text-[#4ade80]'
                            : p.status === 'unavailable'
                              ? 'text-[#ff878e]'
                              : 'text-[#fbbf24]'
                        }`}
                      >
                        {p.status}
                      </span>
                      {p.featured && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#f0dca8]">Featured</span>
                        </>
                      )}
                    </div>

                    <p className="font-[family-name:var(--font-display)] text-sm font-bold text-white truncate">
                      {p.title}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#c7b9b4] tabular-nums">
                      <span>{formattedPrice || 'Price not set'}</span>
                      {discount !== null && (
                        <span className="text-[#4ade80]">-{discount}%</span>
                      )}
                      {p.rating !== null && <span>★ {p.rating.toFixed(1)}</span>}
                      {p.affiliateUrl && <span className="text-[#f0dca8]">Affiliate link set</span>}
                      <a
                        href={p.affiliateUrl || p.productUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="inline-flex items-center gap-1 text-[#e04850] hover:underline"
                      >
                        <span>Open Link</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={p.status}
                    disabled={busyId === p.id}
                    aria-label={`Change status for ${p.title}`}
                    onChange={(e) =>
                      void handleQuickStatus(p, e.target.value as ShopProductStatus)
                    }
                    className="min-h-[34px] border border-[#441d21] bg-[#060304] px-2 text-xs text-[#e8dcd7] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="unavailable">Unavailable</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => openEditForm(p)}
                    className="inline-flex min-h-[34px] items-center gap-1 border border-[#441d21] bg-[#16080a] px-3 text-xs font-medium text-[#e4d7d2] hover:border-[#c81e28] hover:text-white cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleDelete(p)}
                        className="min-h-[34px] border border-[#e01b24] bg-[#7f1119] px-3 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] border border-[#441d21] px-2.5 text-xs text-[#cfc2bd] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      aria-label={`Delete ${p.title}`}
                      className="inline-flex min-h-[34px] items-center gap-1 border border-[#6e1c24] bg-[#21080b] px-3 text-xs font-medium text-[#ff9da3] hover:bg-[#3f0e14] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
