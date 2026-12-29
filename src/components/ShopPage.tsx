import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  Globe,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
} from 'lucide-react';
import {
  computeDiscountPercent,
  fetchActiveShopProducts,
  formatProductPrice,
  MARKETPLACE_META,
  REGION_LABELS,
  type ShopMarketplace,
  type ShopProduct,
  type ShopRegion,
} from '../services/shopService';
import shopHeroBanner from '../assets/images/shop_marketplace_banner_1798543488825.jpg';

interface ShopPageProps {
  onBackHome: () => void;
}

type MarketplaceFilter = 'all' | ShopMarketplace;
type RegionFilter = 'all' | Exclude<ShopRegion, 'both'>;
type SortOption = 'featured' | 'newest' | 'price_asc' | 'price_desc' | 'rating_desc' | 'discount_desc';

const MARKETPLACE_TABS: Array<{ id: MarketplaceFilter; label: string }> = [
  { id: 'all', label: 'All Marketplaces' },
  { id: 'aliexpress', label: 'AliExpress' },
  { id: 'daraz', label: 'Daraz' },
  { id: 'amazon', label: 'Amazon' },
];

const ProductImage = memo(function ProductImage({
  src,
  alt,
  marketplaceLabel,
}: {
  src: string;
  alt: string;
  marketplaceLabel: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-[radial-gradient(ellipse_at_50%_40%,rgba(120,16,24,0.22),rgba(11,6,7,0.98)_75%)] px-4 text-center">
        <Package className="h-9 w-9 text-[#8c6b6e]" aria-hidden="true" />
        <span className="mt-2.5 text-xs tracking-[0.14em] text-[#a79592]">
          {marketplaceLabel}
        </span>
      </div>
    );
  }

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0a0506]">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </div>
  );
});

export function ShopPage({ onBackHome }: ShopPageProps) {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [marketplaceFilter, setMarketplaceFilter] = useState<MarketplaceFilter>('all');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await fetchActiveShopProducts();
      setProducts(items);
    } catch {
      setError('Unable to load shop listings right now. Please try again shortly.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const marketplaceCounts = useMemo(() => {
    const counts: Record<MarketplaceFilter, number> = {
      all: products.length,
      aliexpress: 0,
      daraz: 0,
      amazon: 0,
    };
    for (const item of products) {
      counts[item.marketplace] += 1;
    }
    return counts;
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of products) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = products.filter((item) => {
      if (marketplaceFilter !== 'all' && item.marketplace !== marketplaceFilter) return false;
      if (regionFilter !== 'all' && item.region !== regionFilter && item.region !== 'both') {
        return false;
      }
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      const mLabel = MARKETPLACE_META[item.marketplace].label.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        mLabel.includes(q)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'featured') {
        return Number(b.featured) - Number(a.featured) || b.createdAtMs - a.createdAtMs;
      }
      if (sortBy === 'newest') {
        return b.createdAtMs - a.createdAtMs;
      }
      if (sortBy === 'price_asc') {
        const pa = a.priceAmount ?? Number.POSITIVE_INFINITY;
        const pb = b.priceAmount ?? Number.POSITIVE_INFINITY;
        return pa - pb;
      }
      if (sortBy === 'price_desc') {
        const pa = a.priceAmount ?? Number.NEGATIVE_INFINITY;
        const pb = b.priceAmount ?? Number.NEGATIVE_INFINITY;
        return pb - pa;
      }
      if (sortBy === 'rating_desc') {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        return rb - ra;
      }
      if (sortBy === 'discount_desc') {
        const da = computeDiscountPercent(a.priceAmount, a.originalPriceAmount) ?? -1;
        const db = computeDiscountPercent(b.priceAmount, b.originalPriceAmount) ?? -1;
        return db - da;
      }
      return 0;
    });

    return sorted;
  }, [products, marketplaceFilter, regionFilter, categoryFilter, searchQuery, sortBy]);

  const hasActiveFilters =
    marketplaceFilter !== 'all' ||
    regionFilter !== 'all' ||
    categoryFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setMarketplaceFilter('all');
    setRegionFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
    setSortBy('featured');
  };

  return (
    <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-5 pb-16 pt-2 sm:px-8 lg:px-10">
      {/* Return Navigation */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex min-h-[40px] items-center gap-2 border border-[#3e161a] bg-[#0e0607]/85 px-4 py-2 text-xs font-semibold tracking-[0.12em] text-[#dfd5d1] transition-colors hover:border-[#9e141c] hover:text-white whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
        >
          <ArrowLeft className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
          <span>Back to THE UNKNOWN</span>
        </button>

        <button
          type="button"
          onClick={() => void loadProducts()}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-2 border border-[#3e161a] bg-[#0e0607]/85 px-4 py-2 text-xs font-semibold tracking-[0.1em] text-[#cfc3be] transition-colors hover:border-[#9e141c] hover:text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Storefront Hero Banner */}
      <section className="relative mb-10 overflow-hidden border border-[#4a181e]/80 bg-[#080405] shadow-[0_20px_60px_rgba(0,0,0,0.85)]">
        <img
          src={shopHeroBanner}
          alt="Curated marketplace showcase featuring dark minimalist tech, watch, and book"
          referrerPolicy="no-referrer"
          className="h-[260px] w-full object-cover object-center sm:h-[300px] lg:h-[320px]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050304]/95 via-[#070305]/82 to-[#070305]/45" />
        <div className="absolute inset-0 flex flex-col justify-center px-6 py-8 sm:px-10 lg:max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#e04850]">
            Curated Marketplace Directory
          </p>
          <h1
            className="mt-2 font-[family-name:var(--font-display)] font-black tracking-[0.1em] text-[#f5ece8]"
            style={{ fontSize: 'clamp(1.9rem, 4vw, 3.25rem)', textWrap: 'balance' }}
          >
            THE UNKNOWN Shop
          </h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[#cfc3be] sm:text-lg">
            Verified product links from AliExpress, Daraz, and Amazon for shoppers in Bangladesh and worldwide. Every listing opens directly on its original marketplace.
          </p>
        </div>
      </section>

      {/* Direct Marketplace Quick Access Row */}
      <section
        aria-label="Browse official marketplaces"
        className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        {(['aliexpress', 'daraz', 'amazon'] as ShopMarketplace[]).map((mp) => {
          const meta = MARKETPLACE_META[mp];
          const isSelected = marketplaceFilter === mp;
          return (
            <div
              key={mp}
              className={`flex flex-col justify-between gap-4 border p-5 transition-colors ${
                isSelected
                  ? 'border-[#c9202a] bg-[#16080b]'
                  : 'border-[#38171b] bg-[#0b0506]/90 hover:border-[#6e2128]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.06em] text-[#f4ebe7]">
                    {meta.label}
                  </h2>
                  <span className="text-xs text-[#b5a6a1] tabular-nums whitespace-nowrap shrink-0">
                    {marketplaceCounts[mp]} {marketplaceCounts[mp] === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-[#b9aba6]">{meta.regionNote}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMarketplaceFilter(isSelected ? 'all' : mp)}
                  className={`inline-flex min-h-[40px] flex-1 items-center justify-center border px-4 py-2 text-xs font-semibold tracking-[0.1em] transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'border-[#e01b24] bg-[#7f1119] text-white'
                      : 'border-[#4a1c21] bg-[#140709] text-[#e6dad5] hover:border-[#9e141c] hover:text-white'
                  }`}
                >
                  {isSelected ? 'Showing Selected' : `Filter ${meta.shortLabel}`}
                </button>
                <a
                  href={meta.storefrontUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer-when-downgrade"
                  aria-label={`Visit official ${meta.label} storefront in a new tab`}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-[#3e161a] bg-[#0e0607] px-3.5 py-2 text-xs font-medium text-[#d4c6c1] transition-colors hover:border-[#9e141c] hover:text-white whitespace-nowrap shrink-0"
                >
                  <span>Visit</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          );
        })}
      </section>

      {/* Filter, Search & Sort Controls */}
      <section aria-label="Filter and search products" className="mb-8 space-y-4">
        {/* Marketplace Segmented Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#2d1216] pb-4">
          {MARKETPLACE_TABS.map((tab) => {
            const active = marketplaceFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMarketplaceFilter(tab.id)}
                className={`inline-flex min-h-[40px] items-center gap-2 border px-4 py-2 text-xs font-semibold tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24] ${
                  active
                    ? 'border-[#e01b24] bg-[#6e0e15] text-white'
                    : 'border-[#38171b] bg-[#0d0607] text-[#cfc2bd] hover:border-[#8a1e27] hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[#d9b8ba]/80 tabular-nums">({marketplaceCounts[tab.id]})</span>
              </button>
            );
          })}
        </div>

        {/* Search + Region + Category + Sort Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_190px_190px]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9e8d88]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, categories, or marketplaces..."
              aria-label="Search shop products"
              className="min-h-[44px] w-full border border-[#441d21] bg-[#090405] pl-10 pr-4 text-sm text-[#f4ebe7] placeholder-[#8f807c] focus:border-[#c81e28] focus:outline-none"
            />
          </div>

          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value as RegionFilter)}
            aria-label="Filter by region"
            className="min-h-[44px] border border-[#441d21] bg-[#090405] px-3 text-sm text-[#f0e6e2] focus:border-[#c81e28] focus:outline-none"
          >
            <option value="all">All Regions</option>
            <option value="bangladesh">Bangladesh</option>
            <option value="international">International</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="min-h-[44px] border border-[#441d21] bg-[#090405] px-3 text-sm text-[#f0e6e2] focus:border-[#c81e28] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort products"
            className="min-h-[44px] border border-[#441d21] bg-[#090405] px-3 text-sm text-[#f0e6e2] focus:border-[#c81e28] focus:outline-none"
          >
            <option value="featured">Sort: Featured</option>
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="rating_desc">Highest Rated</option>
            <option value="discount_desc">Biggest Discount</option>
          </select>
        </div>

        {/* Active Result Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#b0a19c]">
          <span className="tabular-nums">
            Showing {filteredProducts.length} of {products.length} verified{' '}
            {products.length === 1 ? 'listing' : 'listings'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-[#e04850] underline-offset-4 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* Main Catalog Area */}
      {error && (
        <div
          role="alert"
          className="mb-8 flex items-start gap-3 border border-[#8a1e27] bg-[#21090c] p-4 text-sm text-[#ff9da3]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col border border-[#2d1216] bg-[#0b0506] animate-pulse"
            >
              <div className="aspect-[4/3] w-full bg-[#170b0d]" />
              <div className="space-y-3 p-5">
                <div className="h-3 w-2/3 bg-[#1d0d10]" />
                <div className="h-5 w-4/5 bg-[#241114]" />
                <div className="h-4 w-1/2 bg-[#1d0d10]" />
                <div className="h-10 w-full bg-[#261114]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <section className="flex flex-col items-center justify-center border border-[#3a171c] bg-[#0a0506]/90 px-6 py-16 text-center">
          <ShoppingBag className="h-11 w-11 text-[#8f666a]" aria-hidden="true" />
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-xl font-bold tracking-[0.08em] text-[#f5ece8]">
            {products.length === 0 ? 'Catalog Ready for Verified Listings' : 'No Matching Products'}
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#bfb1ac]">
            {products.length === 0
              ? 'No products have been published yet. To keep every price, rating, and link accurate, only verified listings added through the Admin Dashboard appear here. You can still browse AliExpress, Daraz, and Amazon directly using the storefront links above.'
              : 'Try adjusting your marketplace, region, category, or search term to see more listings.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-6 inline-flex min-h-[42px] items-center justify-center border border-[#c9202a] bg-[#7f1119] px-6 py-2 text-xs font-bold tracking-[0.12em] text-white transition-colors hover:bg-[#a61621] cursor-pointer"
            >
              Show All Products
            </button>
          ) : (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {(['aliexpress', 'daraz', 'amazon'] as ShopMarketplace[]).map((mp) => (
                <a
                  key={mp}
                  href={MARKETPLACE_META[mp].storefrontUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="inline-flex min-h-[42px] items-center gap-2 border border-[#521a20] bg-[#140709] px-5 py-2 text-xs font-semibold tracking-[0.1em] text-[#f0e5e1] transition-colors hover:border-[#c9202a] hover:bg-[#240b0e] hover:text-white"
                >
                  <span>Browse {MARKETPLACE_META[mp].label}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#e04850]" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section
          aria-label="Shop product catalog"
          className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {filteredProducts.map((product) => {
            const mp = MARKETPLACE_META[product.marketplace];
            const targetUrl = product.affiliateUrl || product.productUrl;
            const formattedPrice = formatProductPrice(product.priceAmount, product.currency);
            const formattedOriginal = formatProductPrice(product.originalPriceAmount, product.currency);
            const discountPct = computeDiscountPercent(
              product.priceAmount,
              product.originalPriceAmount,
            );

            return (
              <article
                key={product.id}
                className="group flex flex-col overflow-hidden border border-[#3a171c] bg-[#0b0506]/95 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#8f1d26] hover:shadow-[0_14px_38px_rgba(0,0,0,0.75)]"
              >
                <ProductImage
                  src={product.imageUrl}
                  alt={product.title}
                  marketplaceLabel={mp.label}
                />

                <div className="flex flex-1 flex-col p-5">
                  {/* Quiet unboxed metadata line */}
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#b5a39e]">
                    <span className="font-semibold text-[#e04850]">{mp.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{product.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3 w-3" aria-hidden="true" />
                      {REGION_LABELS[product.region]}
                    </span>
                  </div>

                  {/* Product Title */}
                  <h3 className="mt-2 font-[family-name:var(--font-display)] text-base font-semibold leading-snug text-[#f5ece8] line-clamp-2">
                    {product.title}
                  </h3>

                  {/* Description (only when provided) */}
                  {product.description && (
                    <p className="mt-2 text-sm leading-relaxed text-[#bdb0ab] line-clamp-2">
                      {product.description}
                    </p>
                  )}

                  {/* Price & Discount (strictly only when verified price is provided) */}
                  <div className="mt-auto pt-4">
                    {(formattedPrice || product.rating !== null) && (
                      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-[#2a1114] pt-3">
                        {formattedPrice ? (
                          <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                            <span className="font-[family-name:var(--font-display)] text-lg font-bold text-white">
                              {formattedPrice}
                            </span>
                            {discountPct !== null && formattedOriginal && (
                              <>
                                <span className="text-xs text-[#8f807c] line-through">
                                  {formattedOriginal}
                                </span>
                                <span className="text-xs font-semibold text-[#4ade80]">
                                  -{discountPct}%
                                </span>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#9c8c88]">
                            Check price on {mp.label}
                          </span>
                        )}

                        {product.rating !== null && (
                          <div
                            className="inline-flex items-center gap-1 text-xs text-[#f0dca8] tabular-nums"
                            aria-label={`Rated ${product.rating.toFixed(1)} out of 5`}
                          >
                            <Star className="h-3.5 w-3.5 fill-current text-[#eab308]" aria-hidden="true" />
                            <span className="font-semibold">{product.rating.toFixed(1)}</span>
                            {product.reviewCount !== null && (
                              <span className="text-[#a69893]">
                                ({product.reviewCount.toLocaleString('en-US')})
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      referrerPolicy="no-referrer-when-downgrade"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#c9202a]/85 bg-[#7f1119] px-4 py-2 text-xs font-bold tracking-[0.12em] text-[#fff6f6] transition-colors hover:bg-[#a61621] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
                    >
                      <span>View Product</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Honest Marketplace & Checkout Disclosure */}
      <footer className="mt-12 border-t border-[#2d1216] pt-6 text-xs leading-relaxed text-[#9f908b]">
        <p>
          Marketplace Notice: THE UNKNOWN Shop links directly to original product pages on AliExpress, Daraz, and Amazon. Pricing, availability, shipping, returns, and order checkout happen directly on the respective marketplace—automatic in-site order placement is not supported. Some outbound product links may include affiliate tracking links at no extra cost to you.
        </p>
      </footer>
    </div>
  );
}
