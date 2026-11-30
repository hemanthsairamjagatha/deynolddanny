import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { products as productsApi, categories as catsApi } from '../../lib/api';
import {
  PageHeader,
  Button,
  Badge,
  Card,
  DataTable,
  SearchBar,
  Select,
  Modal,
  ConfirmModal,
  Tabs,
  AlertBanner,
} from '../../components/ui';
import type { Column } from '../../components/ui';

interface ProductColorChip {
  name: string;
  hex: string;
}

interface AdminProductRow {
  id: string;
  slug: string;
  title: string;
  sku_prefix: string;
  category_id: string | null;
  section_group: string;
  price_paise: number;
  min_price_paise: number;
  max_price_paise: number;
  default_img: string;
  is_active: number;
  is_featured: number;
  variant_count: number;
  total_stock: number;
  colors: ProductColorChip[];
}

interface CatOption {
  id: string;
  title: string;
}

interface StatusCounts {
  active: number;
  archived: number;
  all: number;
}

interface ActionMenuState {
  product: AdminProductRow;
  top: number;
  right: number;
}

function fmt(paise: number) {
  return '₹ ' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function normalizeProductRow(p: Record<string, unknown>): AdminProductRow {
  const basePaise = Number(p.price_paise ?? 0);
  return {
    id: String(p.id ?? ''),
    slug: String(p.slug ?? ''),
    title: String(p.title ?? p.name ?? ''),
    sku_prefix: String(p.sku_prefix ?? ''),
    category_id: p.category_id ? String(p.category_id) : null,
    section_group: String(p.section_group ?? 'mastery'),
    price_paise: basePaise,
    min_price_paise: Number(p.min_price_paise ?? basePaise),
    max_price_paise: Number(p.max_price_paise ?? basePaise),
    default_img: String(p.default_img ?? ''),
    is_active: Number(p.is_active ?? 1),
    is_featured: Number(p.is_featured ?? 0),
    variant_count: Number(p.variant_count ?? 0),
    total_stock: Number(p.total_stock ?? 0),
    colors: Array.isArray(p.colors) ? (p.colors as ProductColorChip[]) : [],
  };
}

export default function ProductsListPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<AdminProductRow[]>([]);
  const [availableColors, setAvailableColors] = useState<ProductColorChip[]>([]);
  const [categories, setCategories] = useState<CatOption[]>([]);
  const [statusCounts, setStatusCounts] = useState<StatusCounts>({ active: 0, archived: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [category, setCategory] = useState('');
  const [sectionGroup, setSectionGroup] = useState('');
  const [colorFilter, setColorFilter] = useState('');
  const [sort, setSort] = useState('featured');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSection, setBulkSection] = useState('mastery');
  const [bulkCategory, setBulkCategory] = useState('');
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');
  const [savingInlinePrice, setSavingInlinePrice] = useState(false);
  const [statusToggleId, setStatusToggleId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Highlighted freshly duplicated copy so it is pinned & unmistakable at row #1
  const [justDuplicated, setJustDuplicated] = useState<{ id: string; sourceTitle: string; row?: AdminProductRow } | null>(null);

  // Interactive Duplicate Modal
  const [dupModalProduct, setDupModalProduct] = useState<AdminProductRow | null>(null);
  const [dupTitle, setDupTitle] = useState('');
  const [dupVisibility, setDupVisibility] = useState<0 | 1>(0);
  const [dupSection, setDupSection] = useState<'mastery' | 'style_space' | 'news'>('mastery');
  const [dupBusy, setDupBusy] = useState(false);

  // Interactive Confirm Modals (Archive / Delete) — no browser alert/confirm popups
  const [archiveTarget, setArchiveTarget] = useState<AdminProductRow | null>(null);
  const [archiveBulkCount, setArchiveBulkCount] = useState<number>(0);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminProductRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteBlockedReason, setDeleteBlockedReason] = useState('');

  // Floating row action popover (never clipped by overflow-x-auto or jammed in a corner)
  const [actionMenu, setActionMenu] = useState<ActionMenuState | null>(null);

  const load = useCallback(
    (
      targetPage = page,
      overrides?: {
        status?: 'active' | 'archived' | 'all';
        sort?: string;
      },
    ) => {
      const effectiveStatus = overrides?.status ?? status;
      const effectiveSort = overrides?.sort ?? sort;
      setLoading(true);
      setError('');
      productsApi
        .list({
          q: search || undefined,
          status: effectiveStatus,
          categoryId: category || undefined,
          sectionGroup: sectionGroup || undefined,
          color: colorFilter || undefined,
          sort: effectiveSort,
          page: targetPage,
          limit: 25,
        })
        .then((res) => {
          if (res.success && res.data) {
            const raw = (res.data.items ?? []) as Record<string, unknown>[];
            if (Array.isArray(res.data.availableColors)) {
              setAvailableColors(res.data.availableColors);
            }
            const counts = res.data.statusCounts as Partial<StatusCounts> | undefined;
            if (counts && typeof counts.all === 'number') {
              setStatusCounts({
                active: Number(counts.active ?? 0),
                archived: Number(counts.archived ?? 0),
                all: Number(counts.all ?? 0),
              });
            }
            setTotal(Number(res.data.total ?? raw.length));
            setTotalPages(Math.max(1, Number(res.data.totalPages ?? 1)));
            setItems(raw.map(normalizeProductRow));
            setSelectedIds([]);
          } else if (!res.success) {
            setError(res.error?.message ?? 'Failed to load products.');
          }
          setLoading(false);
        })
        .catch(() => {
          setError('Network error while loading catalogue.');
          setLoading(false);
        });
    },
    [page, status, sort, search, category, sectionGroup, colorFilter],
  );

  useEffect(() => {
    setPage(1);
    load(1);
  }, [status, category, sectionGroup, colorFilter, sort]);

  useEffect(() => {
    catsApi.list().then((r) => {
      if (r.success && r.data) {
        const raw = r.data as unknown;
        const arr = (Array.isArray(raw) ? raw : (raw as { items?: Record<string, unknown>[] }).items ?? []) as Record<string, unknown>[];
        setCategories(arr.map((c) => ({ id: String(c.id ?? ''), title: String(c.title ?? c.name ?? '') })));
      }
    });
  }, []);

  // Dismiss floating row action menu on outside click, Escape, or viewport scroll
  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [actionMenu]);

  // Keep freshly duplicated item pinned at the top of the table so it is impossible to miss
  const displayItems = (() => {
    if (!justDuplicated) return items;
    const foundInItems = items.find((i) => i.id === justDuplicated.id);
    if (foundInItems) {
      return [foundInItems, ...items.filter((i) => i.id !== justDuplicated.id)];
    }
    if (justDuplicated.row && (status === 'all' || (status === 'archived' && justDuplicated.row.is_active === 0) || (status === 'active' && justDuplicated.row.is_active === 1))) {
      return [justDuplicated.row, ...items];
    }
    return items;
  })();

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allOnPageSelected = displayItems.length > 0 && displayItems.every((i) => selectedIds.includes(i.id));
  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(displayItems.map((i) => i.id));
    }
  };

  const runBulkAction = async (
    action: 'activate' | 'archive' | 'set_section_group' | 'set_category' | 'set_featured',
    value?: string | number | boolean | null,
    label?: string,
  ) => {
    if (selectedIds.length === 0) return;
    if (action === 'archive' && archiveBulkCount === 0) {
      setArchiveBulkCount(selectedIds.length);
      return;
    }
    setBulkBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await productsApi.bulk(selectedIds, action, value);
      if (!res.success) {
        setError(res.error?.message ?? 'Bulk operation failed.');
        return;
      }
      setNotice(`${label ?? 'Updated'} ${res.data?.updated ?? selectedIds.length} product(s).`);
      load(page);
    } finally {
      setBulkBusy(false);
      setArchiveBulkCount(0);
    }
  };

  const confirmArchiveSingle = async () => {
    if (!archiveTarget || archiveBusy) return;
    setArchiveBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await productsApi.archive(archiveTarget.id);
      if (!res.success) {
        setError(res.error?.message ?? `Failed to archive "${archiveTarget.title}".`);
        return;
      }
      setNotice(`Moved "${archiveTarget.title}" to Drafts & Archived (hidden from storefront).`);
      setArchiveTarget(null);
      load(page);
    } finally {
      setArchiveBusy(false);
    }
  };

  const toggleProductVisibility = async (p: AdminProductRow, e: React.MouseEvent) => {
    e.stopPropagation();
    if (statusToggleId) return;
    if (p.is_active === 1) {
      setArchiveTarget(p);
      return;
    }
    setStatusToggleId(p.id);
    setError('');
    setNotice('');
    try {
      const res = await productsApi.restore(p.id);
      if (!res.success) {
        setError(res.error?.message ?? `Failed to publish "${p.title}".`);
        return;
      }
      setNotice(`"${p.title}" is now Live on the storefront.`);
      if (justDuplicated?.id === p.id) {
        setJustDuplicated((prev) => (prev ? { ...prev, row: prev.row ? { ...prev.row, is_active: 1 } : undefined } : null));
      }
      load(page);
    } finally {
      setStatusToggleId(null);
    }
  };

  const openDuplicateModal = (p: AdminProductRow) => {
    setActionMenu(null);
    const cleanBase = p.title.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
    setDupModalProduct(p);
    setDupTitle(`${cleanBase} (Copy)`);
    setDupVisibility(0);
    setDupSection(
      p.section_group === 'style_space' || p.section_group === 'news' ? p.section_group : 'mastery',
    );
  };

  const executeDuplicate = async (openAfter: boolean) => {
    if (!dupModalProduct || dupBusy) return;
    const trimmedTitle = dupTitle.trim() || `${dupModalProduct.title} (Copy)`;
    setDupBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await productsApi.duplicate(dupModalProduct.id, {
        title: trimmedTitle,
        is_active: dupVisibility,
        section_group: dupSection,
      });
      if (!res.success) {
        setError(res.error?.message ?? `Failed to duplicate "${dupModalProduct.title}".`);
        return;
      }
      const created = (res.data ?? {}) as { id?: string; slug?: string; sku_prefix?: string; title?: string; is_active?: number; section_group?: string };
      const newId = String(created.id ?? '');
      const createdTitle = String(created.title ?? trimmedTitle);
      const createdIsActive = Number(created.is_active ?? dupVisibility);

      if (openAfter && newId) {
        setDupModalProduct(null);
        navigate(`/catalog/products/${newId}`);
        return;
      }

      const syntheticRow: AdminProductRow = {
        ...dupModalProduct,
        id: newId,
        slug: String(created.slug ?? `${dupModalProduct.slug}-copy`),
        sku_prefix: String(created.sku_prefix ?? `${dupModalProduct.sku_prefix}-COPY`),
        title: createdTitle,
        section_group: String(created.section_group ?? dupSection),
        is_active: createdIsActive,
        is_featured: 0,
      };

      const targetTab: 'active' | 'archived' = createdIsActive === 1 ? 'active' : 'archived';
      setJustDuplicated({ id: newId, sourceTitle: dupModalProduct.title, row: syntheticRow });
      setDupModalProduct(null);
      setNotice(
        `Created "${createdTitle}" (${createdIsActive === 1 ? 'Live on Store' : 'Draft & Archived'}) — pinned at the top of this list.`,
      );
      setSort('newest');
      if (status !== targetTab) {
        setStatus(targetTab);
      } else {
        load(1, { status: targetTab, sort: 'newest' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to duplicate "${dupModalProduct.title}".`);
    } finally {
      setDupBusy(false);
    }
  };

  const openDeleteModal = (p: AdminProductRow) => {
    setActionMenu(null);
    setDeleteBlockedReason('');
    setDeleteTarget(p);
  };

  const confirmDeleteProduct = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteBlockedReason('');
    try {
      const res = await productsApi.remove(deleteTarget.id);
      if (!res.success) {
        setDeleteBlockedReason(res.error?.message ?? `Could not permanently delete "${deleteTarget.title}".`);
        return;
      }
      setNotice(`Permanently deleted "${deleteTarget.title}".`);
      if (justDuplicated?.id === deleteTarget.id) setJustDuplicated(null);
      setDeleteTarget(null);
      load(page);
    } catch (err) {
      setDeleteBlockedReason(err instanceof Error ? err.message : `Could not delete "${deleteTarget.title}".`);
    } finally {
      setDeleteBusy(false);
    }
  };

  const archiveFromBlockedDelete = async () => {
    if (!deleteTarget || archiveBusy) return;
    setArchiveBusy(true);
    try {
      const res = await productsApi.archive(deleteTarget.id);
      if (!res.success) {
        setDeleteBlockedReason(res.error?.message ?? 'Failed to archive product.');
        return;
      }
      setNotice(`Archived "${deleteTarget.title}" to preserve historical order records.`);
      setDeleteTarget(null);
      setDeleteBlockedReason('');
      load(page);
    } finally {
      setArchiveBusy(false);
    }
  };

  const startInlinePrice = (p: AdminProductRow, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingPriceId(p.id);
    setEditingPriceValue(String(p.price_paise / 100));
  };

  const saveInlinePrice = async (p: AdminProductRow, e: React.MouseEvent | React.FormEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const num = parseFloat(editingPriceValue);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive base price in ₹.');
      return;
    }
    setSavingInlinePrice(true);
    setError('');
    try {
      const res = await productsApi.update(p.id, { price_paise: Math.round(num * 100) });
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to update price.');
        return;
      }
      setEditingPriceId(null);
      setNotice(`Updated base price for "${p.title}" to ₹ ${num.toLocaleString('en-IN')} live.`);
      load(page);
    } finally {
      setSavingInlinePrice(false);
    }
  };

  const categoryName = (id: string | null) => {
    if (!id) return '—';
    return categories.find((c) => c.id === id)?.title ?? id;
  };

  const changeSectionGroup = async (id: string, nextGroup: string, e: React.ChangeEvent<HTMLSelectElement>) => {
    e.stopPropagation();
    const res = await productsApi.update(id, { section_group: nextGroup });
    if (res.success) {
      const label =
        nextGroup === 'mastery'
          ? 'Best Sellers'
          : nextGroup === 'style_space'
            ? 'New Arrivals'
            : 'Editorial / News';
      setNotice(`Moved product to "${label}" live.`);
      load(page);
    } else {
      setError(res.error?.message ?? 'Could not update homepage placement.');
    }
  };

  const cols: Column<AdminProductRow>[] = [
    {
      key: 'select',
      header: '',
      className: 'w-9',
      render: (p) => (
        <div onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={`Select ${p.title}`}
            checked={selectedIds.includes(p.id)}
            onChange={() => toggleSelect(p.id)}
            className="w-4 h-4 rounded border-ink-300 text-ink-900 cursor-pointer"
          />
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Product',
      render: (p) => {
        const isJustCreated = justDuplicated?.id === p.id;
        return (
          <div className="flex items-center gap-3 min-w-[220px]">
            {p.default_img && (
              <img
                src={p.default_img}
                alt=""
                className={`w-10 h-12 rounded-lg object-cover border flex-shrink-0 ${
                  isJustCreated ? 'border-gold-400 ring-2 ring-gold-200' : 'border-ink-200 bg-ink-50'
                }`}
              />
            )}
            <div className="min-w-0">
              <div className="font-medium text-ink-900 flex items-center gap-1.5 flex-wrap">
                <span className="truncate max-w-[220px]">{p.title}</span>
                {isJustCreated && <Badge variant="gold">New Copy</Badge>}
                {p.is_featured === 1 && <Badge variant="gold">Featured</Badge>}
              </div>
              <p className="text-[11px] text-ink-400 font-mono truncate max-w-[240px]">
                {p.sku_prefix || p.id}
                {isJustCreated && justDuplicated?.sourceTitle ? ` · From ${justDuplicated.sourceTitle}` : ''}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'section_group',
      header: 'Placement',
      render: (p) => (
        <div onClick={(e) => e.stopPropagation()}>
          <select
            value={p.section_group || 'mastery'}
            onChange={(e) => changeSectionGroup(p.id, e.target.value, e)}
            className="text-xs px-2 py-1.5 rounded-lg border border-ink-200 bg-white font-medium text-ink-800 hover:border-ink-400 focus:outline-none focus:ring-1 focus:ring-gold-400"
          >
            <option value="mastery">Best Sellers</option>
            <option value="style_space">New Arrivals</option>
            <option value="news">Editorial</option>
          </select>
        </div>
      ),
    },
    {
      key: 'category_id',
      header: 'Category',
      render: (p) => <span className="text-xs text-ink-600 whitespace-nowrap">{categoryName(p.category_id)}</span>,
    },
    {
      key: 'colors',
      header: 'Colours',
      render: (p) => (
        <div className="flex items-center gap-1 flex-wrap max-w-[165px]">
          {p.colors.length === 0 ? (
            <span className="text-xs text-ink-400">—</span>
          ) : (
            <>
              {p.colors.slice(0, 2).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  title={`Filter by ${c.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setColorFilter((prev) => (prev.toLowerCase() === c.name.toLowerCase() ? '' : c.name));
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-ink-200 bg-ink-50/70 hover:border-ink-500 text-[11px] text-ink-700"
                >
                  <span className="w-2 h-2 rounded-full border border-ink-300 flex-shrink-0" style={{ backgroundColor: c.hex }} />
                  <span className="truncate max-w-[68px]">{c.name}</span>
                </button>
              ))}
              {p.colors.length > 2 && (
                <span className="text-[11px] text-ink-500 px-1 font-medium" title={p.colors.slice(2).map((x) => x.name).join(', ')}>
                  +{p.colors.length - 2}
                </span>
              )}
            </>
          )}
        </div>
      ),
    },
    {
      key: 'price_paise',
      header: 'Price',
      render: (p) => (
        <div onClick={(e) => e.stopPropagation()} className="whitespace-nowrap">
          {editingPriceId === p.id ? (
            <form onSubmit={(e) => saveInlinePrice(p, e)} className="flex items-center gap-1">
              <input
                type="number"
                step="1"
                min="1"
                value={editingPriceValue}
                onChange={(e) => setEditingPriceValue(e.target.value)}
                className="w-20 px-2 py-1 text-xs border border-ink-300 rounded bg-white"
                autoFocus
              />
              <Button size="sm" variant="primary" loading={savingInlinePrice} type="submit">
                Save
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditingPriceId(null)}>
                ✕
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5 group">
              <div>
                <span className="text-sm font-medium text-ink-900">
                  {p.min_price_paise !== p.max_price_paise
                    ? `${fmt(p.min_price_paise)} – ${fmt(p.max_price_paise)}`
                    : fmt(p.min_price_paise || p.price_paise)}
                </span>
                {p.min_price_paise !== p.max_price_paise && (
                  <span className="block text-[10px] text-gold-700 font-medium">Multi-price</span>
                )}
              </div>
              <button
                type="button"
                title="Quick-edit base price"
                onClick={(e) => startInlinePrice(p, e)}
                className="opacity-60 group-hover:opacity-100 text-[11px] px-1.5 py-0.5 rounded border border-ink-200 hover:border-ink-500 text-ink-600"
              >
                ✎
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'total_stock',
      header: 'Stock',
      render: (p) => (
        <span
          className={`text-xs whitespace-nowrap ${
            p.total_stock === 0 ? 'text-red-600 font-semibold' : p.total_stock <= 5 ? 'text-amber-700 font-medium' : 'text-ink-600'
          }`}
        >
          {p.total_stock} · {p.variant_count}v
        </span>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => toggleProductVisibility(p, e)}
          disabled={statusToggleId === p.id}
          title={p.is_active === 1 ? 'Live — click to Archive / Hide' : 'Draft / Archived — click to Publish Live'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all whitespace-nowrap ${
            p.is_active === 1
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              : 'bg-ink-100 text-ink-700 border-ink-200 hover:bg-gold-50 hover:border-gold-300 hover:text-gold-800'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${p.is_active === 1 ? 'bg-emerald-500' : 'bg-ink-400'}`} />
          <span>{statusToggleId === p.id ? 'Updating…' : p.is_active === 1 ? 'Live' : 'Draft / Archived'}</span>
        </button>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      render: (p) => (
        <div className="flex items-center gap-1.5 justify-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/catalog/products/${p.id}`)}
          >
            Edit
          </Button>
          <button
            type="button"
            aria-label={`More actions for ${p.title}`}
            title="Duplicate, Archive or Delete"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const openUpward = window.innerHeight - rect.bottom < 190;
              setActionMenu((prev) =>
                prev?.product.id === p.id
                  ? null
                  : {
                      product: p,
                      top: openUpward ? Math.max(12, rect.top - 178) : rect.bottom + 6,
                      right: Math.max(16, window.innerWidth - rect.right),
                    },
              );
            }}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              actionMenu?.product.id === p.id
                ? 'bg-ink-900 text-white border-ink-900'
                : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500 hover:bg-ink-50'
            }`}
          >
            Actions ▾
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage live garments, customize draft copies before publishing, and archive or delete products cleanly."
        feedback={
          error
            ? { type: 'error', message: error, onDismiss: () => setError('') }
            : notice && !justDuplicated
              ? { type: 'success', message: notice, onDismiss: () => setNotice('') }
              : null
        }
        actions={<Button onClick={() => navigate('/catalog/products/new')}>+ New Product</Button>}
      />

      {/* Interactive Status Switcher Tabs */}
      <Tabs
        active={status}
        onChange={(next) => {
          setJustDuplicated(null);
          setStatus(next as 'active' | 'archived' | 'all');
        }}
        tabs={[
          { id: 'active', label: 'Live on Store', count: statusCounts.active },
          { id: 'archived', label: 'Drafts & Archived', count: statusCounts.archived },
          { id: 'all', label: 'All Products', count: statusCounts.all },
        ]}
      />

      {justDuplicated && (
        <div className="mb-4 bg-gold-50 border border-gold-300 text-ink-900 text-sm px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Badge variant="gold">New Copy Ready</Badge>
            <span>
              <strong>{justDuplicated.row?.title ?? 'Duplicated product'}</strong> is pinned at the top of{' '}
              <strong>{justDuplicated.row?.is_active === 1 ? 'Live on Store' : 'Drafts & Archived'}</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="primary" onClick={() => navigate(`/catalog/products/${justDuplicated.id}`)}>
              Open in Editor →
            </Button>
            {justDuplicated.row && justDuplicated.row.is_active === 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => toggleProductVisibility(justDuplicated.row!, e)}
              >
                Publish Live Now
              </Button>
            )}
            <button
              type="button"
              onClick={() => setJustDuplicated(null)}
              className="text-xs text-ink-500 hover:text-ink-900 px-1.5"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {notice && !justDuplicated && (
        <div className="mb-4">
          <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />
        </div>
      )}
      {error && (
        <div className="mb-4">
          <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 mb-3">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search products by title, Product ID, or SKU…"
          className="flex-1 min-w-[220px] max-w-sm"
        />
        <button
          onClick={() => {
            setPage(1);
            load(1);
          }}
          className="px-4 py-2 text-sm bg-white border border-ink-200 rounded-lg hover:bg-ink-50 transition-colors"
        >
          Search
        </button>
        <Select
          options={[
            { value: 'featured', label: 'Sort: Featured' },
            { value: 'newest', label: 'Sort: Newest First' },
            { value: 'price_asc', label: 'Sort: Price Low → High' },
            { value: 'price_desc', label: 'Sort: Price High → Low' },
            { value: 'title_asc', label: 'Sort: Title A → Z' },
            { value: 'stock_asc', label: 'Sort: Lowest Stock First' },
          ]}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          label=""
          className="w-48"
        />
        <Select
          options={[
            { value: '', label: 'All Placements' },
            { value: 'mastery', label: 'Best Sellers' },
            { value: 'style_space', label: 'New Arrivals' },
            { value: 'news', label: 'Editorial / News' },
          ]}
          value={sectionGroup}
          onChange={(e) => setSectionGroup(e.target.value)}
          label=""
          className="w-40"
        />
        <Select
          options={[{ value: '', label: 'All Categories' }, ...categories.map((c) => ({ value: c.id, label: c.title }))]}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          label=""
          className="w-44"
        />
      </div>

      {/* Interactive Colour Filter Swatch Pills */}
      {availableColors.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mb-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400 mr-1">
            Colour Filter:
          </span>
          <button
            type="button"
            onClick={() => setColorFilter('')}
            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
              !colorFilter
                ? 'bg-ink-900 text-white border-ink-900'
                : 'bg-white text-ink-600 border-ink-200 hover:border-ink-500'
            }`}
          >
            All Colours
          </button>
          {availableColors.map((c) => {
            const active = colorFilter.toLowerCase() === c.name.toLowerCase();
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => setColorFilter(active ? '' : c.name)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-ink-900 text-white border-ink-900'
                    : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500'
                }`}
              >
                <span className="w-3 h-3 rounded-full border border-ink-300" style={{ backgroundColor: c.hex }} />
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Bulk Operations Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 px-3 py-2 bg-white border border-ink-200 rounded-xl">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-ink-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allOnPageSelected}
              onChange={toggleSelectAll}
              className="w-4 h-4 rounded border-ink-300 text-ink-900"
            />
            Select page ({displayItems.length})
          </label>
          <span className="text-xs text-ink-400">
            · Showing {displayItems.length} of {total} products
          </span>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold">{selectedIds.length} selected</Badge>
            <Button size="sm" variant="outline" loading={bulkBusy} onClick={() => runBulkAction('activate', undefined, 'Activated')}>
              Publish Live
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={bulkBusy}
              onClick={() => runBulkAction('archive', undefined, 'Archived')}
              className="text-amber-700 border-amber-200 hover:bg-amber-50"
            >
              Archive
            </Button>
            <Button size="sm" variant="outline" loading={bulkBusy} onClick={() => runBulkAction('set_featured', true, 'Marked Featured')}>
              Mark Featured
            </Button>
            <div className="flex items-center gap-1">
              <select
                value={bulkSection}
                onChange={(e) => setBulkSection(e.target.value)}
                className="text-xs px-2 py-1.5 rounded-lg border border-ink-200 bg-white"
              >
                <option value="mastery">Best Sellers</option>
                <option value="style_space">New Arrivals</option>
                <option value="news">Editorial / News</option>
              </select>
              <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => runBulkAction('set_section_group', bulkSection, 'Moved placement for')}>
                Move Placement
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <select
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                className="text-xs px-2 py-1.5 rounded-lg border border-ink-200 bg-white"
              >
                <option value="">Uncategorised</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => runBulkAction('set_category', bulkCategory || null, 'Assigned category for')}>
                Assign Category
              </Button>
            </div>
          </div>
        )}
      </div>

      <Card padding={false}>
        <DataTable
          columns={cols}
          data={displayItems}
          loading={loading}
          onRowClick={(p) => navigate(`/catalog/products/${p.id}`)}
          emptyTitle={status === 'archived' ? 'No archived or draft products' : 'No products found'}
          emptyDescription={
            status === 'archived'
              ? 'Draft copies and archived garments will appear here when hidden from the storefront.'
              : 'Create your first product or adjust your search filters.'
          }
        />
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 text-xs text-ink-500">
          <span>
            Page {page} of {totalPages} ({total} total products)
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1 || loading}
              onClick={() => {
                const next = Math.max(1, page - 1);
                setPage(next);
                load(next);
              }}
            >
              ← Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages || loading}
              onClick={() => {
                const next = Math.min(totalPages, page + 1);
                setPage(next);
                load(next);
              }}
            >
              Next →
            </Button>
          </div>
        </div>
      )}

      {/* Interactive Floating Row Actions Popover */}
      {actionMenu && (
        <div
          style={{ top: actionMenu.top, right: actionMenu.right }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-56 bg-white border border-ink-200 rounded-xl shadow-xl py-1.5 animate-fade-in"
        >
          <div className="px-3 py-1.5 border-b border-ink-100">
            <p className="text-xs font-semibold text-ink-900 truncate">{actionMenu.product.title}</p>
            <p className="text-[10px] font-mono text-ink-400 truncate">{actionMenu.product.sku_prefix}</p>
          </div>
          <button
            type="button"
            onClick={() => openDuplicateModal(actionMenu.product)}
            className="w-full text-left px-3 py-2 text-xs hover:bg-ink-50 flex flex-col gap-0.5 transition-colors"
          >
            <span className="font-medium text-ink-900">Duplicate Product…</span>
            <span className="text-[11px] text-ink-500">Clone variants, pricing &amp; images</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              const target = actionMenu.product;
              setActionMenu(null);
              toggleProductVisibility(target, e);
            }}
            className="w-full text-left px-3 py-2 text-xs hover:bg-ink-50 flex flex-col gap-0.5 transition-colors"
          >
            <span className="font-medium text-ink-900">
              {actionMenu.product.is_active === 1 ? 'Archive (Hide from Store)' : 'Publish Live to Store'}
            </span>
            <span className="text-[11px] text-ink-500">
              {actionMenu.product.is_active === 1 ? 'Move to Drafts & Archived tab' : 'Make visible to shoppers now'}
            </span>
          </button>
          <div className="my-1 border-t border-ink-100" />
          <button
            type="button"
            onClick={() => openDeleteModal(actionMenu.product)}
            className="w-full text-left px-3 py-2 text-xs hover:bg-red-50 flex flex-col gap-0.5 transition-colors"
          >
            <span className="font-medium text-red-600">Delete Permanently…</span>
            <span className="text-[11px] text-red-400">Remove garment &amp; variants</span>
          </button>
        </div>
      )}

      {/* Interactive Duplicate Product Modal */}
      <Modal
        open={Boolean(dupModalProduct)}
        onClose={() => !dupBusy && setDupModalProduct(null)}
        title="Duplicate Product"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDupModalProduct(null)} disabled={dupBusy}>
              Cancel
            </Button>
            <Button variant="outline" loading={dupBusy} onClick={() => executeDuplicate(false)}>
              Create Copy Here
            </Button>
            <Button variant="primary" loading={dupBusy} onClick={() => executeDuplicate(true)}>
              Duplicate &amp; Open Editor →
            </Button>
          </>
        }
      >
        {dupModalProduct && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-ink-50 border border-ink-200">
              {dupModalProduct.default_img && (
                <img src={dupModalProduct.default_img} alt="" className="w-12 h-14 rounded-lg object-cover border border-ink-200 flex-shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-900 truncate">{dupModalProduct.title}</p>
                <p className="text-xs text-ink-500">
                  Cloning {dupModalProduct.variant_count} variants, size prices, gallery photos &amp; tax rules
                </p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">New Product Title</label>
              <input
                value={dupTitle}
                onChange={(e) => setDupTitle(e.target.value)}
                placeholder="Enter title for cloned product"
                className="w-full px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-gold-400"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">Initial Visibility</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDupVisibility(0)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    dupVisibility === 0
                      ? 'border-ink-900 bg-ink-900 text-white'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-ink-400'
                  }`}
                >
                  <p className="text-xs font-semibold">Save as Draft (Recommended)</p>
                  <p className={`text-[11px] mt-0.5 ${dupVisibility === 0 ? 'text-ink-300' : 'text-ink-500'}`}>
                    Hidden on storefront under Drafts &amp; Archived
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setDupVisibility(1)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    dupVisibility === 1
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-ink-400'
                  }`}
                >
                  <p className="text-xs font-semibold">Publish Live Immediately</p>
                  <p className={`text-[11px] mt-0.5 ${dupVisibility === 1 ? 'text-emerald-100' : 'text-ink-500'}`}>
                    Appears right away on your store
                  </p>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">Homepage Placement</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['mastery', 'Best Sellers'],
                    ['style_space', 'New Arrivals'],
                    ['news', 'Editorial'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDupSection(val)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                      dupSection === val
                        ? 'bg-ink-900 text-white border-ink-900'
                        : 'bg-white text-ink-700 border-ink-200 hover:border-ink-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Interactive Single Archive ConfirmModal */}
      <ConfirmModal
        open={Boolean(archiveTarget)}
        onClose={() => !archiveBusy && setArchiveTarget(null)}
        title="Archive Product"
        confirmLabel="Move to Drafts & Archived"
        variant="primary"
        loading={archiveBusy}
        onConfirm={confirmArchiveSingle}
        description={
          archiveTarget && (
            <div className="space-y-2">
              <p>
                Hide <strong>{archiveTarget.title}</strong> from the storefront and move it to the{' '}
                <strong>Drafts &amp; Archived</strong> tab?
              </p>
              <p className="text-xs text-ink-500">
                Existing order records stay intact, and you can publish it live again anytime with one click.
              </p>
            </div>
          )
        }
      />

      {/* Interactive Bulk Archive ConfirmModal */}
      <ConfirmModal
        open={archiveBulkCount > 0}
        onClose={() => !bulkBusy && setArchiveBulkCount(0)}
        title={`Archive ${archiveBulkCount} Products`}
        confirmLabel={`Archive ${archiveBulkCount} Selected`}
        variant="primary"
        loading={bulkBusy}
        onConfirm={() => runBulkAction('archive', undefined, 'Archived')}
        description={`Hide ${archiveBulkCount} selected product(s) from the storefront and move them to Drafts & Archived?`}
      />

      {/* Interactive Permanent Delete Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleteBusy && !archiveBusy && setDeleteTarget(null)}
        title="Delete Product Permanently"
        confirmLabel="Delete Permanently"
        variant="danger"
        loading={deleteBusy}
        secondaryAction={
          deleteBlockedReason
            ? { label: 'Archive Instead', onClick: archiveFromBlockedDelete, loading: archiveBusy }
            : undefined
        }
        onConfirm={confirmDeleteProduct}
        description={
          deleteTarget && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-ink-50 border border-ink-200">
                {deleteTarget.default_img && (
                  <img src={deleteTarget.default_img} alt="" className="w-10 h-12 rounded-lg object-cover border border-ink-200 flex-shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900 truncate">{deleteTarget.title}</p>
                  <p className="text-xs text-ink-500 font-mono">{deleteTarget.sku_prefix} · {deleteTarget.variant_count} variants</p>
                </div>
              </div>
              <p>
                This will permanently remove <strong>{deleteTarget.title}</strong>, its variants, and its gallery mapping. This cannot be undone.
              </p>
              {deleteBlockedReason && <AlertBanner variant="warning" message={deleteBlockedReason} />}
            </div>
          )
        }
      />
    </div>
  );
}
