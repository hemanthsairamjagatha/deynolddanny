import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { products as productsApi, categories as catsApi, collections as colsApi } from '../../lib/api';
import { uploadLocalMediaFile } from '../../lib/mediaUpload';
import {
  PageHeader,
  Button,
  Input,
  Textarea,
  Select,
  Card,
  Badge,
  Tabs,
  Spinner,
  Modal,
  ConfirmModal,
  AlertBanner,
  InfoTooltip,
} from '../../components/ui';
import { MediaPickerModal } from '../../components/MediaPickerModal';

interface CatOption {
  id: string;
  title: string;
}

interface VariantRow {
  id: string;
  sku: string;
  color_name?: string | null;
  color?: string | null;
  color_hex?: string | null;
  size: string;
  price_paise?: number | null;
  compare_paise?: number | null;
  stock: number;
  reserved_stock?: number;
  reserved?: number;
  is_active: number;
}

interface GalleryImageItem {
  url: string;
  color_name: string;
  kind: 'model' | 'normal';
  alt_text?: string;
}

interface VariantEditDraft {
  color_name: string;
  color_hex: string;
  priceRupees: string;
  compareRupees: string;
  stock: string;
  is_active: 0 | 1;
  dirty?: boolean;
}

interface DraftColorEntry {
  name: string;
  hex: string;
}

type PickerTarget = { kind: 'model' | 'normal'; colorName: string };

function fmt(paise: number) {
  return (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function sameColor(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export default function ProductEditor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id || id === 'new';

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteBlockedReason, setDeleteBlockedReason] = useState('');
  const [savingVariants, setSavingVariants] = useState(false);
  const [tab, setTab] = useState('details');
  const [categories, setCategories] = useState<CatOption[]>([]);
  const [collectionsList, setCollectionsList] = useState<CatOption[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [showMoreCollections, setShowMoreCollections] = useState(false);
  const [showAdvancedIdentity, setShowAdvancedIdentity] = useState(false);

  const [form, setForm] = useState({
    title: '',
    slug: '',
    sku_prefix: '',
    category_id: '',
    priceRupees: '',
    compareRupees: '',
    badge: '',
    section_group: 'mastery',
    gender: 'Men',
    tag: '',
    default_img: '',
    hover_img: '',
    description: '',
    material: '',
    care_guide: '',
    size_and_fit: '',
    composition_care: '',
    shipping_returns: '',
    hsn_code: '6203',
    gst_rate_bps: 1200,
    is_active: 1,
    is_featured: 0,
  });

  const [isDirty, setIsDirty] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const skuManuallyEditedRef = useRef(false);

  // Create-mode multi-colour + size starter (synced live with Photography Studio!)
  const [draftColors, setDraftColors] = useState<DraftColorEntry[]>([
    { name: 'Black', hex: '#111111' },
  ]);
  const [newDraftColorName, setNewDraftColorName] = useState('');
  const [newDraftColorHex, setNewDraftColorHex] = useState('#8C7355');
  const [showDraftColorForm, setShowDraftColorForm] = useState(false);
  const [initialSizesInput, setInitialSizesInput] = useState('S, M, L, XL');
  const [initialStock, setInitialStock] = useState('10');

  // Unified Photography Studio state (Model View [unlimited per colour] + Normal View [unlimited per colour])
  const [gallery, setGallery] = useState<GalleryImageItem[]>([]);
  const [activePhotoColor, setActivePhotoColor] = useState<string>(''); // '' = Base / Shared across colours
  const [pasteUrlKind, setPasteUrlKind] = useState<'model' | 'normal' | null>(null);
  const [pasteUrlInput, setPasteUrlInput] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'model' | 'normal' | null>(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const modelFilesInputRef = useRef<HTMLInputElement>(null);
  const normalFilesInputRef = useRef<HTMLInputElement>(null);
  const pendingPhotoColorRef = useRef<string>('');

  // Variants & Pricing state
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<Record<string, VariantEditDraft>>({});
  const [bulkSizePrices, setBulkSizePrices] = useState<Record<string, string>>({});
  const [bulkColorPrices, setBulkColorPrices] = useState<Record<string, string>>({});
  const [bulkColorHexes, setBulkColorHexes] = useState<Record<string, string>>({});
  const [renameColors, setRenameColors] = useState<Record<string, string>>({});
  const [confirmRemoveColor, setConfirmRemoveColor] = useState<string | null>(null);
  const [confirmRemoveSize, setConfirmRemoveSize] = useState<string | null>(null);
  const [confirmDeleteVariantId, setConfirmDeleteVariantId] = useState<string | null>(null);

  // Quick Add Size Across All Colours Modal
  const [addSizeModal, setAddSizeModal] = useState(false);
  const [newSizeForm, setNewSizeForm] = useState({ size: '', priceRupees: '', stock: '10' });

  // Cross-Sells State
  const [crossSells, setCrossSells] = useState<Array<{ target_product_id: string; relation_type: 'style_it_with' | 'related' }>>([]);
  const [allProducts, setAllProducts] = useState<Array<{ id: string; title: string; slug: string; default_img: string; price_paise: number }>>([]);
  const [crossSellSearch, setCrossSellSearch] = useState('');
  const [savingCrossSells, setSavingCrossSells] = useState(false);

  // Quick Add Colour Across All Sizes Modal
  const [addColorModal, setAddColorModal] = useState(false);
  const [newColorForm, setNewColorForm] = useState({
    name: '',
    hex: '#8C7355',
    priceRupees: '',
    imageUrl: '',
    stock: '15',
  });

  // Single Variant Modal
  const [variantModal, setVariantModal] = useState(false);
  const [variantForm, setVariantForm] = useState({
    sku: '',
    color_name: 'Black',
    color_hex: '#111111',
    size: 'M',
    priceRupees: '',
    compareRupees: '',
    stock: '5',
  });

  // Bulk Matrix Generator Modal
  const [matrixModal, setMatrixModal] = useState(false);
  const [matrixSizesInput, setMatrixSizesInput] = useState('S, M, L, XL, XXL');
  const [matrixColors, setMatrixColors] = useState<Array<{ name: string; hex: string }>>([
    { name: 'Black', hex: '#111111' },
  ]);
  const [matrixStock, setMatrixStock] = useState('5');
  const [matrixSizePrices, setMatrixSizePrices] = useState<Record<string, string>>({});
  const [matrixColorPrices, setMatrixColorPrices] = useState<Record<string, string>>({});

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const hydrateVariants = (rows: VariantRow[]) => {
    setVariants(rows);
    const nextDrafts: Record<string, VariantEditDraft> = {};
    for (const v of rows) {
      nextDrafts[v.id] = {
        color_name: String(v.color_name ?? v.color ?? 'Default'),
        color_hex: String(v.color_hex || '#111111'),
        priceRupees: v.price_paise != null ? String(v.price_paise / 100) : '',
        compareRupees: v.compare_paise != null ? String(v.compare_paise / 100) : '',
        stock: String(v.stock ?? 0),
        is_active: v.is_active ? 1 : 0,
        dirty: false,
      };
    }
    setVariantDrafts(nextDrafts);
  };

  const classifyLoadedGallery = (
    rawImgs: Array<string | { url?: string; image_url?: string; color_name?: string | null; alt_text?: string | null }>,
    defaultImg: string,
    hoverImg: string,
  ): GalleryImageItem[] => {
    const modelCountByColor = new Map<string, number>();
    const parsed: GalleryImageItem[] = [];
    const seen = new Set<string>();

    for (const raw of rawImgs) {
      const url = typeof raw === 'string' ? raw.trim() : String(raw.url ?? raw.image_url ?? '').trim();
      if (!url) continue;
      const colorName = typeof raw === 'string' ? '' : String(raw.color_name ?? '').trim();
      const altText = typeof raw === 'string' ? '' : String(raw.alt_text ?? '').trim();
      const dedupeKey = `${colorName.toLowerCase()}::${url}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const cKey = colorName.toLowerCase();
      const currentModels = modelCountByColor.get(cKey) ?? 0;
      let kind: 'model' | 'normal';
      if (/^normal\b/i.test(altText)) {
        kind = 'normal';
      } else if (/^model\b/i.test(altText)) {
        kind = 'model';
      } else if (hoverImg && url === hoverImg.trim()) {
        kind = 'normal';
      } else if (defaultImg && url === defaultImg.trim()) {
        kind = 'model';
      } else {
        kind = currentModels === 0 ? 'model' : 'normal';
      }

      if (kind === 'model') {
        modelCountByColor.set(cKey, currentModels + 1);
      }
      parsed.push({ url, color_name: colorName, kind, alt_text: altText });
    }

    // Ensure Base product covers (default_img = Model 1, hover_img = Normal 1) appear cleanly if not yet in product_images
    if (defaultImg.trim() && !parsed.some((p) => p.url === defaultImg.trim() && p.color_name === '')) {
      parsed.unshift({ url: defaultImg.trim(), color_name: '', kind: 'model', alt_text: 'Model View — Main' });
    }
    if (hoverImg.trim() && !parsed.some((p) => p.url === hoverImg.trim() && p.color_name === '')) {
      parsed.push({ url: hoverImg.trim(), color_name: '', kind: 'normal', alt_text: 'Normal View — Main' });
    }
    return parsed;
  };

  const reloadProduct = async (productId: string) => {
    const res = await productsApi.get(productId);
    if (res.success && res.data) {
      const p = res.data as Record<string, unknown>;
      const defaultImg = String(p.default_img ?? '');
      const hoverImg = String(p.hover_img ?? '');
      setForm({
        title: String(p.title ?? p.name ?? ''),
        slug: String(p.slug ?? ''),
        sku_prefix: String(p.sku_prefix ?? ''),
        category_id: String(p.category_id ?? ''),
        priceRupees: p.price_paise ? String(Number(p.price_paise) / 100) : '',
        compareRupees: p.compare_paise ? String(Number(p.compare_paise) / 100) : '',
        badge: String(p.badge ?? ''),
        section_group: String(p.section_group ?? 'mastery'),
        gender: String(p.gender ?? 'Men'),
        tag: String(p.tag ?? ''),
        default_img: defaultImg,
        hover_img: hoverImg,
        description: String(p.description ?? ''),
        material: String(p.material ?? ''),
        care_guide: String(p.care_guide ?? ''),
        size_and_fit: Array.isArray(p.size_and_fit) ? (p.size_and_fit as string[]).join('\n') : '',
        composition_care: Array.isArray(p.composition_care) ? (p.composition_care as string[]).join('\n') : '',
        shipping_returns: Array.isArray(p.shipping_returns) ? (p.shipping_returns as string[]).join('\n') : '',
        hsn_code: String(p.hsn_code ?? '6203'),
        gst_rate_bps: Number(p.gst_rate_bps ?? 1200),
        is_active: Number(p.is_active ?? 1),
        is_featured: Number(p.is_featured ?? 0),
      });
      const loadedCols = Array.isArray(p.collection_ids)
        ? (p.collection_ids as unknown[]).map((c) => String(c)).filter(Boolean)
        : [];
      setCollectionIds(loadedCols);
      if (loadedCols.length > 1) setShowMoreCollections(true);
      setIsDirty(false);
      hydrateVariants((p.variants ?? []) as VariantRow[]);
      const csRaw = (p.crossSells ?? []) as Array<{ target_product_id?: string; relation_type?: string }>;
      setCrossSells(
        csRaw
          .filter((x) => x.target_product_id && (x.relation_type === 'style_it_with' || x.relation_type === 'related'))
          .map((x) => ({
            target_product_id: String(x.target_product_id),
            relation_type: x.relation_type as 'style_it_with' | 'related',
          })),
      );
      const imgs = (p.images ?? []) as Array<string | { url?: string; image_url?: string; color_name?: string | null; alt_text?: string | null }>;
      setGallery(classifyLoadedGallery(imgs, defaultImg, hoverImg));
    }
  };

  useEffect(() => {
    catsApi.list().then((r) => {
      if (r.success && r.data) {
        const raw = r.data as unknown;
        const arr = (Array.isArray(raw) ? raw : (raw as { items?: Record<string, unknown>[] }).items ?? []) as Record<string, unknown>[];
        setCategories(arr.map((c) => ({ id: String(c.id ?? ''), title: String(c.title ?? c.name ?? '') })));
      }
    });
    colsApi.list().then((r) => {
      if (r.success && r.data) {
        const raw = r.data as unknown;
        const arr = (Array.isArray(raw) ? raw : (raw as { items?: Record<string, unknown>[] }).items ?? []) as Record<string, unknown>[];
        setCollectionsList(arr.map((c) => ({ id: String(c.id ?? ''), title: String(c.title ?? c.name ?? '') })));
      }
    });

    if (!isNew && id) {
      reloadProduct(id).finally(() => setLoading(false));
      productsApi.list({ status: 'active', limit: 100 }).then((r) => {
        if (r.success && r.data?.items) {
          setAllProducts(
            (r.data.items as Array<Record<string, unknown>>)
              .filter((p) => String(p.id) !== id)
              .map((p) => ({
                id: String(p.id ?? ''),
                title: String(p.title ?? ''),
                slug: String(p.slug ?? ''),
                default_img: String(p.default_img ?? ''),
                price_paise: Number(p.price_paise ?? 0),
              })),
          );
        }
      });
    }
  }, [id, isNew]);

  const distinctSizes = useMemo(() => Array.from(new Set(variants.map((v) => v.size))), [variants]);
  const distinctColors = useMemo(() => {
    const map = new Map<string, { name: string; hex: string; pricePaise: number | null }>();
    for (const v of variants) {
      const cName = String(v.color_name ?? v.color ?? 'Default').trim();
      const key = cName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: cName, hex: String(v.color_hex || '#111111'), pricePaise: v.price_paise ?? null });
      }
    }
    return Array.from(map.values());
  }, [variants]);

  const activePhotoPalette = useMemo<DraftColorEntry[]>(() => {
    if (isNew) return draftColors;
    const base = distinctColors.map((c) => ({ name: c.name, hex: c.hex }));
    // Include any color_name currently used in gallery even if its variants were deleted
    for (const g of gallery) {
      if (g.color_name && !base.some((x) => sameColor(x.name, g.color_name))) {
        base.push({ name: g.color_name, hex: '#111111' });
      }
    }
    return base;
  }, [isNew, draftColors, distinctColors, gallery]);

  const parsedMatrixSizes = useMemo(
    () =>
      Array.from(
        new Set(
          matrixSizesInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ),
    [matrixSizesInput],
  );
  const dirtyCount = useMemo(
    () => Object.values(variantDrafts).filter((d) => d.dirty).length,
    [variantDrafts],
  );

  const hasUnsavedChanges = isDirty || dirtyCount > 0;
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  const updateForm = (updater: (f: typeof form) => typeof form) => {
    setForm(updater);
    setIsDirty(true);
  };

  const discountPct = useMemo(() => {
    const p = parseFloat(form.priceRupees || '0');
    const c = parseFloat(form.compareRupees || '0');
    if (p > 0 && c > p) return Math.round(((c - p) / c) * 100);
    return 0;
  }, [form.priceRupees, form.compareRupees]);

  const parseLines = (text: string) =>
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

  const autoSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const autoSku = (name: string) =>
    'DD-' +
    name
      .replace(/[^a-zA-Z0-9]+/g, '')
      .toUpperCase()
      .slice(0, 6);

  // Derive Model (unlimited) & Normal (unlimited) images for the active colour pill
  const activeColorModelImgs = useMemo(
    () => gallery.filter((g) => g.kind === 'model' && sameColor(g.color_name, activePhotoColor)),
    [gallery, activePhotoColor],
  );
  const activeColorNormalImgs = useMemo(
    () => gallery.filter((g) => g.kind === 'normal' && sameColor(g.color_name, activePhotoColor)),
    [gallery, activePhotoColor],
  );

  const computeCoverDefaults = (items: GalleryImageItem[]) => {
    const firstModel =
      items.find((x) => x.kind === 'model' && x.color_name === '')?.url ||
      items.find((x) => x.kind === 'model')?.url ||
      items[0]?.url ||
      '';
    const firstNormal =
      items.find((x) => x.kind === 'normal' && x.color_name === '')?.url ||
      items.find((x) => x.kind === 'normal')?.url ||
      items.find((x) => x.url !== firstModel)?.url ||
      '';
    return { defaultImg: firstModel, hoverImg: firstNormal };
  };

  const serializeGalleryPayload = (items: GalleryImageItem[]) => {
    const ordered: Array<{ image_url: string; url: string; color_name: string; alt_text: string; sort_order: number }> = [];
    // Order: Normal photos first per colour (unlimited), then Model photos per colour (unlimited)
    let normalIdx = 0;
    let modelIdx = 0;
    for (const item of items) {
      if (item.kind === 'normal') {
        normalIdx += 1;
        ordered.push({
          image_url: item.url,
          url: item.url,
          color_name: item.color_name || '',
          alt_text: `Normal View — Shot ${normalIdx}`,
          sort_order: ordered.length,
        });
      }
    }
    for (const item of items) {
      if (item.kind === 'model') {
        modelIdx += 1;
        ordered.push({
          image_url: item.url,
          url: item.url,
          color_name: item.color_name || '',
          alt_text: `Model View — Shot ${modelIdx}`,
          sort_order: ordered.length,
        });
      }
    }
    return ordered;
  };

  const commitGallery = async (next: GalleryImageItem[], successLabel?: string) => {
    setError('');
    setNotice('');
    setGallery(next);
    const { defaultImg, hoverImg } = computeCoverDefaults(next);
    setForm((prev) => ({
      ...prev,
      default_img: defaultImg,
      hover_img: hoverImg,
    }));

    if (isNew || !id) {
      if (successLabel) setNotice(successLabel);
      return;
    }

    const serialized = serializeGalleryPayload(next);
    const [imgRes, coverRes] = await Promise.all([
      productsApi.updateImages(id, serialized),
      productsApi.update(id, { default_img: defaultImg, hover_img: hoverImg }),
    ]);
    if (!imgRes.success || !coverRes.success) {
      setError(imgRes.error?.message ?? coverRes.error?.message ?? 'Failed to save product photography.');
      await reloadProduct(id);
      return;
    }
    setNotice(successLabel ?? 'Updated colour-based photography live to storefront.');
  };

  const kindLabel = (kind: 'model' | 'normal') => (kind === 'model' ? 'Model View' : 'Normal View');

  const addImagesForColor = async (kind: 'model' | 'normal', colorName: string, urls: string[]) => {
    const cleaned = urls.map((u) => u.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    const additions: GalleryImageItem[] = [];
    for (const u of cleaned) {
      if (!gallery.some((g) => g.kind === kind && sameColor(g.color_name, colorName) && g.url === u)) {
        additions.push({ url: u, color_name: colorName, kind });
      }
    }
    if (additions.length === 0) return;
    await commitGallery(
      [...gallery, ...additions],
      `Added ${additions.length} ${kindLabel(kind)} photo${additions.length > 1 ? 's' : ''} (${colorName || 'Shared'}).`,
    );
  };

  const removeImageAt = async (kind: 'model' | 'normal', colorName: string, targetIdx: number) => {
    let seen = -1;
    const next = gallery.filter((g) => {
      if (g.kind === kind && sameColor(g.color_name, colorName)) {
        seen += 1;
        return seen !== targetIdx;
      }
      return true;
    });
    await commitGallery(next, `Removed ${kindLabel(kind)} photo (${colorName || 'Shared'}).`);
  };

  const reorderImageAt = async (
    kind: 'model' | 'normal',
    colorName: string,
    fromIdx: number,
    direction: -1 | 1 | 'first',
  ) => {
    const matching = gallery.filter((g) => g.kind === kind && sameColor(g.color_name, colorName));
    const others = gallery.filter((g) => !(g.kind === kind && sameColor(g.color_name, colorName)));
    if (fromIdx < 0 || fromIdx >= matching.length) return;
    const nextMatching = [...matching];
    if (direction === 'first') {
      const [picked] = nextMatching.splice(fromIdx, 1);
      nextMatching.unshift(picked);
    } else {
      const targetIdx = fromIdx + direction;
      if (targetIdx < 0 || targetIdx >= nextMatching.length) return;
      [nextMatching[fromIdx], nextMatching[targetIdx]] = [nextMatching[targetIdx], nextMatching[fromIdx]];
    }
    await commitGallery(
      kind === 'model' ? [...nextMatching, ...others] : [...others, ...nextMatching],
      direction === 'first' ? `Set Main ${kindLabel(kind)} photo for ${colorName || 'Shared'}.` : `Reordered ${kindLabel(kind)} photos.`,
    );
  };

  const reassignImageColor = async (
    kind: 'model' | 'normal',
    colorName: string,
    targetIdx: number,
    nextColor: string,
  ) => {
    let seen = -1;
    const next = gallery.map((g) => {
      if (g.kind === kind && sameColor(g.color_name, colorName)) {
        seen += 1;
        if (seen === targetIdx) {
          return { ...g, color_name: nextColor };
        }
      }
      return g;
    });
    await commitGallery(next, `Moved ${kindLabel(kind)} photo to "${nextColor || 'Shared / All Colours'}".`);
  };

  const handleFilesPicked = async (kind: 'model' | 'normal', colorName: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const existingCount = gallery.filter((g) => g.kind === kind && sameColor(g.color_name, colorName)).length;
    setUploadingPhoto(true);
    setUploadingKind(kind);
    setError('');
    try {
      const uploadedUrls: string[] = [];
      const arr = Array.from(files);
      for (let i = 0; i < arr.length; i += 1) {
        setUploadProgress(`Uploading ${kindLabel(kind)} photo ${i + 1} / ${arr.length}…`);
        const hintBase = form.slug || form.title || 'product';
        const res = await uploadLocalMediaFile(arr[i], {
          folder: 'products',
          altText: `${form.title || hintBase} ${kind === 'model' ? 'Model' : 'Normal'}`,
          nameHint: `${hintBase}-${colorName || 'base'}-${kind}-${existingCount + i + 1}`,
        });
        if (!res.success) {
          setError(res.message);
          continue;
        }
        uploadedUrls.push(res.asset.url);
      }
      if (uploadedUrls.length > 0) {
        await addImagesForColor(kind, colorName, uploadedUrls);
      }
    } finally {
      setUploadingPhoto(false);
      setUploadingKind(null);
      setUploadProgress('');
      if (modelFilesInputRef.current) modelFilesInputRef.current.value = '';
      if (normalFilesInputRef.current) normalFilesInputRef.current.value = '';
    }
  };

  const removeColorFromStudio = (colorName: string) => {
    if (isNew) {
      const remaining = draftColors.filter((c) => !sameColor(c.name, colorName));
      setDraftColors(remaining);
      setGallery((prev) => prev.filter((g) => !sameColor(g.color_name, colorName)));
      if (sameColor(activePhotoColor, colorName)) {
        setActivePhotoColor(remaining[0]?.name ?? '');
      }
      setIsDirty(true);
      setNotice(`Removed colour "${colorName}".`);
      return;
    }
    setConfirmRemoveColor(colorName);
  };

  const addDraftColor = () => {
    const cleanName = newDraftColorName.trim();
    if (!cleanName) {
      setError('Enter a colour name before adding.');
      return;
    }
    if (draftColors.some((c) => sameColor(c.name, cleanName))) {
      setError(`Colour "${cleanName}" is already added.`);
      return;
    }
    const safeHex = /^#[0-9A-Fa-f]{6}$/.test(newDraftColorHex) ? newDraftColorHex : '#111111';
    setDraftColors((prev) => [...prev, { name: cleanName, hex: safeHex }]);
    setActivePhotoColor(cleanName);
    setNewDraftColorName('');
    setShowDraftColorForm(false);
    setError('');
    setNotice(`Added colour "${cleanName}" — upload its Model & Normal photos below.`);
  };

  const save = async () => {
    setError('');
    setNotice('');
    const pricePaise = Math.round(parseFloat(form.priceRupees || '0') * 100);
    const comparePaise = form.compareRupees.trim() ? Math.round(parseFloat(form.compareRupees) * 100) : null;
    if (!form.title.trim() || pricePaise <= 0) {
      setError('Product Title and a positive Selling Price (₹) are required.');
      return;
    }
    const effectiveSlug = form.slug.trim() || autoSlug(form.title);
    if (!effectiveSlug) {
      setError('Could not derive a URL slug — please enter a valid product title.');
      return;
    }
    if (comparePaise !== null && (!Number.isFinite(comparePaise) || comparePaise <= pricePaise)) {
      setError('Compare / MRP Price must be strictly greater than Selling Price.');
      return;
    }

    setSaving(true);
    try {
      const { defaultImg, hoverImg } = computeCoverDefaults(gallery);
      const effectiveDefault = form.default_img.trim() || defaultImg;
      const effectiveHover = form.hover_img.trim() || hoverImg;

      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        slug: effectiveSlug,
        sku_prefix: form.sku_prefix.trim() || autoSku(form.title),
        category_id: form.category_id || null,
        collection_ids: collectionIds,
        price_paise: pricePaise,
        compare_paise: comparePaise,
        badge: form.badge.trim() || null,
        section_group: form.section_group,
        gender: form.gender,
        tag: form.tag.trim() || null,
        default_img: effectiveDefault,
        hover_img: effectiveHover,
        description: form.description,
        material: form.material,
        care_guide: form.care_guide,
        size_and_fit: parseLines(form.size_and_fit),
        composition_care: parseLines(form.composition_care),
        shipping_returns: parseLines(form.shipping_returns),
        hsn_code: form.hsn_code || '6203',
        gst_rate_bps: Number(form.gst_rate_bps) || 1200,
        is_active: form.is_active ? 1 : 0,
        is_featured: form.is_featured ? 1 : 0,
      };

      if (isNew) {
        const parsedInitSizes = Array.from(
          new Set(
            initialSizesInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        );
        const safeStock = Math.max(0, parseInt(initialStock || '0', 10) || 0);
        const colorsToSeed = draftColors.length > 0 ? draftColors : [{ name: 'Black', hex: '#111111' }];
        if (parsedInitSizes.length > 0) {
          payload.initial_variants = colorsToSeed.flatMap((col) =>
            parsedInitSizes.map((sz) => ({
              size: sz,
              color_name: col.name,
              color_hex: /^#[0-9A-Fa-f]{6}$/.test(col.hex) ? col.hex : '#111111',
              stock: safeStock,
            })),
          );
        }

        const serialized = serializeGalleryPayload(gallery);
        if (serialized.length > 0) {
          payload.initial_images = serialized.map((img) => ({
            url: img.url,
            color_name: img.color_name,
            alt_text: img.alt_text,
          }));
        }
      }

      const res = isNew ? await productsApi.create(payload) : await productsApi.update(id!, payload);
      if (!res.success) {
        setError(res.error?.message ?? 'Save failed — please check required fields.');
        return;
      }
      setIsDirty(false);
      if (isNew && res.data?.id) {
        navigate(`/catalog/products/${String(res.data.id)}`);
      } else {
        setNotice('Saved product live & refreshed storefront cache.');
      }
    } finally {
      setSaving(false);
    }
  };

  const updateDraft = (vid: string, patch: Partial<VariantEditDraft>) => {
    setVariantDrafts((prev) => ({
      ...prev,
      [vid]: {
        ...(prev[vid] ?? { color_name: 'Default', color_hex: '#111111', priceRupees: '', compareRupees: '', stock: '0', is_active: 1 }),
        ...patch,
        dirty: true,
      },
    }));
  };

  const saveAllVariantEdits = async () => {
    if (!id) return;
    setError('');
    setNotice('');
    const updates = Object.entries(variantDrafts)
      .filter(([, d]) => d.dirty)
      .map(([variantId, d]) => ({
        variantId,
        color_name: d.color_name.trim() || 'Default',
        color_hex: /^#[0-9A-Fa-f]{6}$/.test(d.color_hex) ? d.color_hex : '#111111',
        price_paise: d.priceRupees.trim() === '' ? null : Math.round(parseFloat(d.priceRupees) * 100),
        compare_paise: d.compareRupees.trim() === '' ? null : Math.round(parseFloat(d.compareRupees) * 100),
        stock: Math.max(0, parseInt(d.stock || '0', 10)),
        is_active: d.is_active,
      }));

    if (updates.length === 0) return;
    const invalid = updates.find(
      (u) =>
        (u.price_paise !== null && (!Number.isFinite(u.price_paise) || u.price_paise <= 0)) ||
        (u.compare_paise !== null && (!Number.isFinite(u.compare_paise) || u.compare_paise <= 0)),
    );
    if (invalid) {
      setError('Variant prices must be blank (inherit base price) or a positive rupee amount.');
      return;
    }

    setSavingVariants(true);
    try {
      const res = await productsApi.variants.bulkPrice(id, updates);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to save variant pricing.');
        return;
      }
      await reloadProduct(id);
      setNotice(`Saved ${updates.length} variant update(s) live to storefront.`);
    } finally {
      setSavingVariants(false);
    }
  };

  const applyQuickColorPrice = async (colorName: string, defaultHex: string) => {
    if (!id) return;
    setError('');
    setNotice('');
    const raw = (bulkColorPrices[colorName] ?? '').trim();
    const hex = bulkColorHexes[colorName] || defaultHex;
    const pricePaise = raw === '' ? null : Math.round(parseFloat(raw) * 100);
    if (pricePaise !== null && (!Number.isFinite(pricePaise) || pricePaise <= 0)) {
      setError(`Enter a valid positive rupee price for colour ${colorName} (or leave blank to inherit base).`);
      return;
    }
    setSavingVariants(true);
    try {
      const res = await productsApi.variants.bulkPrice(id, [
        {
          color_name: colorName,
          color_hex: /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : defaultHex,
          price_paise: pricePaise,
        },
      ]);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to apply colour-wise price.');
        return;
      }
      await reloadProduct(id);
      setNotice(
        pricePaise === null
          ? `Colour "${colorName}" now inherits base price (₹ ${form.priceRupees}).`
          : `Set all "${colorName}" sizes to ₹ ${fmt(pricePaise)} live.`,
      );
    } finally {
      setSavingVariants(false);
    }
  };

  const renameColorOption = async (oldName: string) => {
    if (!id) return;
    const nextName = (renameColors[oldName] ?? '').trim();
    if (!nextName || sameColor(nextName, oldName)) {
      setError('Enter a different colour name to rename.');
      return;
    }
    setError('');
    setNotice('');
    setSavingVariants(true);
    try {
      const res = await productsApi.variants.bulkPrice(id, [
        { color_name: oldName, new_color_name: nextName },
      ]);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to rename colour.');
        return;
      }
      setRenameColors((prev) => {
        const copy = { ...prev };
        delete copy[oldName];
        return copy;
      });
      if (sameColor(activePhotoColor, oldName)) {
        setActivePhotoColor(nextName);
      }
      await reloadProduct(id);
      setNotice(`Renamed "${oldName}" to "${nextName}" across variants & photos.`);
    } finally {
      setSavingVariants(false);
    }
  };

  const confirmRemoveColorExec = async () => {
    if (!id || !confirmRemoveColor) return;
    const target = confirmRemoveColor;
    setError('');
    setNotice('');
    setSavingVariants(true);
    try {
      const hasVariant = distinctColors.some((c) => sameColor(c.name, target));
      let deletedCount = 0;
      let deactivatedCount = 0;
      if (hasVariant) {
        const res = await productsApi.removeColor(id, target);
        if (!res.success) {
          setError(res.error?.message ?? 'Failed to remove colour.');
          return;
        }
        deletedCount = res.data?.deletedCount ?? 0;
        deactivatedCount = res.data?.deactivatedCount ?? 0;
      }
      if (gallery.some((g) => sameColor(g.color_name, target))) {
        const cleanedGallery = gallery.filter((g) => !sameColor(g.color_name, target));
        await productsApi.updateImages(id, serializeGalleryPayload(cleanedGallery));
      }
      if (sameColor(activePhotoColor, target)) setActivePhotoColor('');
      setConfirmRemoveColor(null);
      await reloadProduct(id);
      setNotice(
        hasVariant
          ? `Removed colour "${target}" (${deletedCount} deleted, ${deactivatedCount} deactivated).`
          : `Removed colour "${target}" from photography studio.`,
      );
    } finally {
      setSavingVariants(false);
    }
  };

  const addNewSizeAcrossColors = async () => {
    if (!id || !newSizeForm.size.trim()) {
      setError('Enter a size label (e.g. XXL or IT 56).');
      return;
    }
    setError('');
    setNotice('');
    setSavingVariants(true);
    try {
      const sizeLabel = newSizeForm.size.trim();
      const colorsToUse =
        distinctColors.length > 0
          ? distinctColors.map((c) => ({ name: c.name, hex: c.hex }))
          : [{ name: 'Black', hex: '#111111' }];
      const customPaise =
        newSizeForm.priceRupees.trim() !== '' ? Math.round(parseFloat(newSizeForm.priceRupees) * 100) : null;
      const res = await productsApi.variants.matrix(id, {
        sizes: [sizeLabel],
        colors: colorsToUse,
        initialStock: Math.max(0, parseInt(newSizeForm.stock || '10', 10)),
        sizePrices: customPaise ? { [sizeLabel]: customPaise } : undefined,
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to add size across colours.');
        return;
      }
      await reloadProduct(id);
      setAddSizeModal(false);
      setNewSizeForm({ size: '', priceRupees: '', stock: '10' });
      setNotice(`Added size "${sizeLabel}" across ${colorsToUse.length} colour(s).`);
    } finally {
      setSavingVariants(false);
    }
  };

  const confirmRemoveSizeExec = async () => {
    if (!id || !confirmRemoveSize) return;
    const target = confirmRemoveSize;
    setError('');
    setNotice('');
    setSavingVariants(true);
    try {
      const res = await productsApi.removeSize(id, target);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to remove size.');
        return;
      }
      setConfirmRemoveSize(null);
      await reloadProduct(id);
      setNotice(`Removed size "${target}" (${res.data?.deletedCount ?? 0} deleted, ${res.data?.deactivatedCount ?? 0} deactivated).`);
    } finally {
      setSavingVariants(false);
    }
  };

  const toggleCrossSell = (targetId: string, relationType: 'style_it_with' | 'related') => {
    setCrossSells((prev) => {
      const exists = prev.some((x) => x.target_product_id === targetId && x.relation_type === relationType);
      if (exists) {
        return prev.filter((x) => !(x.target_product_id === targetId && x.relation_type === relationType));
      }
      return [...prev, { target_product_id: targetId, relation_type: relationType }];
    });
  };

  const saveCrossSells = async () => {
    if (!id) return;
    setSavingCrossSells(true);
    setError('');
    setNotice('');
    try {
      const res = await productsApi.updateCrossSells(
        id,
        crossSells.map((item, idx) => ({ ...item, sort_order: idx + 1 })),
      );
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to save styling links.');
        return;
      }
      setNotice(`Saved ${crossSells.length} styling / cross-sell link(s) live.`);
    } finally {
      setSavingCrossSells(false);
    }
  };

  const addNewColorAcrossSizes = async () => {
    if (!id || !newColorForm.name.trim()) {
      setError('Enter a colour name (e.g. Camel or Midnight Navy).');
      return;
    }
    setError('');
    setSavingVariants(true);
    try {
      const sizesToCreate = distinctSizes.length > 0 ? distinctSizes : ['S', 'M', 'L', 'XL'];
      const colorName = newColorForm.name.trim();
      const colorHex = /^#[0-9A-Fa-f]{6}$/.test(newColorForm.hex) ? newColorForm.hex : '#111111';
      const customPaise =
        newColorForm.priceRupees.trim() !== '' ? Math.round(parseFloat(newColorForm.priceRupees) * 100) : null;
      const res = await productsApi.variants.matrix(id, {
        sizes: sizesToCreate,
        colors: [{ name: colorName, hex: colorHex }],
        initialStock: Math.max(0, parseInt(newColorForm.stock || '15', 10)),
        colorPrices: customPaise ? { [colorName]: customPaise } : undefined,
        colorImages: newColorForm.imageUrl.trim() ? { [colorName]: newColorForm.imageUrl.trim() } : undefined,
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to add colour across sizes.');
        return;
      }
      await reloadProduct(id);
      setActivePhotoColor(colorName);
      setAddColorModal(false);
      setNewColorForm({ name: '', hex: '#8C7355', priceRupees: '', imageUrl: '', stock: '15' });
      setNotice(`Added colour "${colorName}" across ${sizesToCreate.length} size(s).`);
    } finally {
      setSavingVariants(false);
    }
  };

  const applyQuickSizePrice = async (size: string) => {
    if (!id) return;
    setError('');
    setNotice('');
    const raw = (bulkSizePrices[size] ?? '').trim();
    const pricePaise = raw === '' ? null : Math.round(parseFloat(raw) * 100);
    if (pricePaise !== null && (!Number.isFinite(pricePaise) || pricePaise <= 0)) {
      setError(`Enter a valid positive rupee price for size ${size} (or leave blank to reset).`);
      return;
    }
    setSavingVariants(true);
    try {
      const res = await productsApi.variants.bulkPrice(id, [{ size, price_paise: pricePaise }]);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to apply size-wise price.');
        return;
      }
      await reloadProduct(id);
      setNotice(
        pricePaise === null
          ? `Reset size "${size}" to base price (₹ ${form.priceRupees}).`
          : `Set all "${size}" variants to ₹ ${fmt(pricePaise)} live.`,
      );
    } finally {
      setSavingVariants(false);
    }
  };

  const addVariant = async () => {
    if (!id || !variantForm.sku.trim()) {
      setError('SKU is required for the new variant.');
      return;
    }
    setError('');
    const pricePaise =
      variantForm.priceRupees.trim() !== '' ? Math.round(parseFloat(variantForm.priceRupees) * 100) : null;
    const comparePaise =
      variantForm.compareRupees.trim() !== '' ? Math.round(parseFloat(variantForm.compareRupees) * 100) : null;

    const res = await productsApi.variants.create(id, {
      sku: variantForm.sku.trim(),
      color_name: variantForm.color_name.trim() || 'Black',
      color_hex: variantForm.color_hex || '#111111',
      size: variantForm.size.trim() || 'M',
      price_paise: pricePaise,
      compare_paise: comparePaise,
      stock: Math.max(0, parseInt(variantForm.stock || '0', 10)),
    });
    if (!res.success) {
      setError(res.error?.message ?? 'Failed to add variant.');
      return;
    }
    await reloadProduct(id);
    setVariantModal(false);
    setVariantForm({ sku: '', color_name: 'Black', color_hex: '#111111', size: 'M', priceRupees: '', compareRupees: '', stock: '5' });
    setNotice('Added variant live.');
  };

  const generateMatrix = async () => {
    if (!id || parsedMatrixSizes.length === 0 || matrixColors.length === 0) {
      setError('Provide at least one size and one colour.');
      return;
    }
    setError('');
    setSavingVariants(true);
    try {
      const sizePrices: Record<string, number | null> = {};
      for (const sz of parsedMatrixSizes) {
        const raw = (matrixSizePrices[sz] ?? '').trim();
        if (raw !== '') {
          const paise = Math.round(parseFloat(raw) * 100);
          if (Number.isFinite(paise) && paise > 0) sizePrices[sz] = paise;
        }
      }
      const colorPrices: Record<string, number | null> = {};
      for (const col of matrixColors) {
        const cName = col.name.trim();
        const raw = (matrixColorPrices[cName] ?? '').trim();
        if (cName && raw !== '') {
          const paise = Math.round(parseFloat(raw) * 100);
          if (Number.isFinite(paise) && paise > 0) colorPrices[cName] = paise;
        }
      }
      const res = await productsApi.variants.matrix(id, {
        sizes: parsedMatrixSizes,
        colors: matrixColors.filter((c) => c.name.trim()),
        initialStock: Math.max(0, parseInt(matrixStock || '5', 10)),
        sizePrices: Object.keys(sizePrices).length > 0 ? sizePrices : undefined,
        colorPrices: Object.keys(colorPrices).length > 0 ? colorPrices : undefined,
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Matrix generation failed.');
        return;
      }
      await reloadProduct(id);
      setMatrixModal(false);
      setNotice(`Generated ${res.data?.count ?? 0} size × colour variant(s).`);
    } finally {
      setSavingVariants(false);
    }
  };

  const confirmDeleteVariantExec = async () => {
    if (!id || !confirmDeleteVariantId) return;
    setSavingVariants(true);
    try {
      const res = await productsApi.variants.delete(id, confirmDeleteVariantId);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to remove variant.');
        return;
      }
      setConfirmDeleteVariantId(null);
      await reloadProduct(id);
      setNotice('Variant removed / deactivated.');
    } finally {
      setSavingVariants(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (isNew || !id || deleting) return;
    setDeleting(true);
    setDeleteBlockedReason('');
    setError('');
    try {
      const res = await productsApi.remove(id);
      if (!res.success) {
        setDeleteBlockedReason(res.error?.message ?? 'Could not permanently delete product.');
        return;
      }
      setDeleteModalOpen(false);
      navigate('/catalog/products');
    } catch (err) {
      setDeleteBlockedReason(err instanceof Error ? err.message : 'Could not permanently delete product.');
    } finally {
      setDeleting(false);
    }
  };

  const archiveInsteadOfDelete = async () => {
    if (isNew || !id || archiving) return;
    setArchiving(true);
    try {
      const res = await productsApi.archive(id);
      if (!res.success) {
        setDeleteBlockedReason(res.error?.message ?? 'Could not archive product.');
        return;
      }
      updateForm((f) => ({ ...f, is_active: 0 }));
      setIsDirty(false);
      setDeleteModalOpen(false);
      setDeleteBlockedReason('');
      setNotice('Archived product (hidden from storefront).');
    } finally {
      setArchiving(false);
    }
  };

  const duplicateCurrentProduct = async () => {
    if (isNew || !id || duplicating) return;
    setDuplicating(true);
    setError('');
    try {
      const res = await productsApi.duplicate(id);
      if (!res.success) {
        setError(res.error?.message ?? 'Could not duplicate product.');
        return;
      }
      const created = (res.data ?? {}) as { id?: string; title?: string };
      if (created.id) {
        setNotice(`Cloned into draft "${created.title ?? 'Copy'}".`);
        navigate(`/catalog/products/${created.id}`);
      }
    } finally {
      setDuplicating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }

  const basePricePaise = Math.round(parseFloat(form.priceRupees || '0') * 100);
  const effectiveFeedback = error
    ? { type: 'error' as const, message: error, onDismiss: () => setError('') }
    : uploadProgress
      ? { type: 'info' as const, message: uploadProgress }
      : notice
        ? { type: 'success' as const, message: notice, onDismiss: () => setNotice('') }
        : hasUnsavedChanges
          ? { type: 'warning' as const, message: 'Unsaved changes pending' }
          : null;

  const renderPhotoGalleryPanel = (kind: 'model' | 'normal') => {
    const isModel = kind === 'model';
    const items = isModel ? activeColorModelImgs : activeColorNormalImgs;
    const isPastingHere = pasteUrlKind === kind;
    const activeColorLabel = activePhotoColor || 'Shared / Base';
    const mainBadgeLabel = isModel ? 'Main Model' : 'Main Normal';
    const viewName = isModel ? 'Model View (On-Model Shots · Unlimited)' : 'Normal / Garment View (Product-Only · Unlimited)';

    return (
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pendingPhotoColorRef.current = activePhotoColor;
          handleFilesPicked(kind, activePhotoColor, e.dataTransfer.files);
        }}
        className={`rounded-xl border border-ink-200 p-4 space-y-3 ${isModel ? 'bg-white' : 'bg-ink-50/40'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-ink-900 uppercase tracking-wider flex items-center gap-2">
              {viewName}
              <Badge variant={isModel ? 'gold' : 'info'}>
                {items.length} photo{items.length === 1 ? '' : 's'}
              </Badge>
            </p>
            <p className="text-[11px] text-ink-500 mt-0.5">
              {isModel ? (
                <>
                  Unlimited on-model shots for <strong>{activeColorLabel}</strong>. Photo #1 powers{' '}
                  <strong>Model View ON</strong> &amp; the primary storefront card.
                </>
              ) : (
                <>
                  Unlimited garment-only flat-lay, back &amp; fabric detail shots for <strong>{activeColorLabel}</strong>.
                  Photo #1 appears when shoppers switch <strong>Model View OFF</strong> or hover the card.
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant="secondary"
              loading={uploadingPhoto && uploadingKind === kind}
              onClick={() => {
                pendingPhotoColorRef.current = activePhotoColor;
                (isModel ? modelFilesInputRef.current : normalFilesInputRef.current)?.click();
              }}
            >
              {isModel ? '+ Add Model Photos' : '+ Add Normal Photos'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPickerTarget({ kind, colorName: activePhotoColor })}
            >
              Media Library
            </Button>
            <button
              type="button"
              onClick={() => {
                if (isPastingHere) {
                  setPasteUrlKind(null);
                } else {
                  setPasteUrlKind(kind);
                  setPasteUrlInput('');
                }
              }}
              className="text-xs text-ink-600 hover:text-ink-900 underline px-1"
            >
              {isPastingHere ? 'Cancel URL' : 'Paste URL'}
            </button>
          </div>
        </div>

        {isPastingHere && (
          <div className="flex gap-2 p-2.5 rounded-lg bg-ink-50 border border-ink-200">
            <input
              value={pasteUrlInput}
              onChange={(e) => setPasteUrlInput(e.target.value)}
              placeholder={`Paste ${isModel ? 'Model' : 'Normal'} View image or video URL (https://... or /images/...)`}
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-ink-300 rounded-lg"
            />
            <Button
              size="sm"
              onClick={() => {
                addImagesForColor(kind, activePhotoColor, [pasteUrlInput]);
                setPasteUrlInput('');
                setPasteUrlKind(null);
              }}
            >
              Add Media
            </Button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {items.map((item, idx) => (
            <div key={`${kind}-${item.url}-${idx}`} className="flex flex-col rounded-xl overflow-hidden border border-ink-200 bg-white">
              <div className="relative aspect-[3/4] overflow-hidden bg-ink-100">
                {/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(item.url) ? (
                  <video src={item.url} className="w-full h-full object-cover" autoPlay muted loop playsInline preload="metadata" />
                ) : (
                  <img src={item.url} alt="" className="w-full h-full object-cover" />
                )}
                {idx === 0 && (
                  <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-ink-900/90 text-white text-[10px] font-semibold">
                    {mainBadgeLabel}
                  </span>
                )}
                <button
                  type="button"
                  title="Remove photo"
                  onClick={() => removeImageAt(kind, activePhotoColor, idx)}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 hover:bg-red-600 text-white text-[10px] font-bold flex items-center justify-center"
                >
                  ✕
                </button>
              </div>
              <div className="p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => reorderImageAt(kind, activePhotoColor, idx, -1)}
                      className="px-1.5 py-0.5 rounded border border-ink-200 text-[10px] hover:bg-ink-100 disabled:opacity-30"
                      title="Move left"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => reorderImageAt(kind, activePhotoColor, idx, 1)}
                      className="px-1.5 py-0.5 rounded border border-ink-200 text-[10px] hover:bg-ink-100 disabled:opacity-30"
                      title="Move right"
                    >
                      →
                    </button>
                  </div>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => reorderImageAt(kind, activePhotoColor, idx, 'first')}
                      className="px-2 py-0.5 rounded bg-ink-900 text-white text-[10px] font-medium hover:bg-ink-800"
                    >
                      Make Main
                    </button>
                  )}
                </div>
                {activePhotoPalette.length > 0 && (
                  <select
                    aria-label="Move photo to colour"
                    value={item.color_name}
                    onChange={(e) => reassignImageColor(kind, activePhotoColor, idx, e.target.value)}
                    className="w-full px-1.5 py-1 text-[11px] border border-ink-200 rounded bg-ink-50 text-ink-700"
                  >
                    <option value="">Shared / Base</option>
                    {activePhotoPalette.map((c) => (
                      <option key={c.name} value={c.name}>
                        Move to: {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => {
              pendingPhotoColorRef.current = activePhotoColor;
              (isModel ? modelFilesInputRef.current : normalFilesInputRef.current)?.click();
            }}
            className="aspect-[3/4] rounded-xl border-2 border-dashed border-ink-300 hover:border-gold-400 bg-white transition-colors flex flex-col items-center justify-center text-ink-400 hover:text-gold-700 gap-1 p-3 text-center"
          >
            <span className="text-2xl">+</span>
            <span className="text-xs font-medium">{isModel ? 'Upload Model Photos' : 'Upload Normal Photos'}</span>
            <span className="text-[10px] text-ink-400">Multi-select or drag here</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Hidden device upload pickers for Model (multi-file) and Normal (multi-file) */}
      <input
        ref={modelFilesInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => handleFilesPicked('model', pendingPhotoColorRef.current, e.target.files)}
      />
      <input
        ref={normalFilesInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => handleFilesPicked('normal', pendingPhotoColorRef.current, e.target.files)}
      />

      <PageHeader
        title={isNew ? 'Create New Garment' : form.title || 'Edit Product'}
        description={
          isNew
            ? 'Configure identity, pricing, colour-wise Model & Normal photography, and inventory in one flow.'
            : `Product ID: ${id} · ${form.sku_prefix || 'SKU Pending'}`
        }
        feedback={effectiveFeedback}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {!isNew && id && (
              <a
                href={`/products/${encodeURIComponent(form.slug.trim() || id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 text-xs font-medium text-ink-700 border border-ink-200 rounded-lg hover:border-ink-900 bg-white transition-colors"
              >
                View Live ↗
              </a>
            )}
            <Button
              variant="outline"
              onClick={() => {
                if (hasUnsavedChanges) {
                  setLeaveConfirmOpen(true);
                } else {
                  navigate('/catalog/products');
                }
              }}
            >
              Back
            </Button>
            <Button loading={saving} onClick={save}>
              {isNew ? 'Create Product' : 'Save Changes'}
            </Button>
          </div>
        }
      />

      <Tabs
        tabs={[
          { id: 'details', label: '1. Overview & Colour Photography' },
          {
            id: 'variants',
            label: '2. Sizes, Pricing & Stock',
            count: isNew ? undefined : variants.length,
          },
          { id: 'cross_sells', label: '3. Style It With', count: crossSells.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'details' && (
        <div className="max-w-5xl space-y-6">
          {/* SECTION 1: Core Identity & Storefront Placement */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">1. Garment Identity &amp; Storefront Placement</h2>
                <p className="text-xs text-ink-500 mt-0.5">
                  Name the piece, choose where it appears on the homepage, and control whether customers can buy it live.
                </p>
              </div>
              {/* Interactive Featured Pill + Visibility Pill */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => updateForm((f) => ({ ...f, is_featured: f.is_featured === 1 ? 0 : 1 }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                    form.is_featured === 1
                      ? 'bg-gold-50 border-gold-400 text-gold-900'
                      : 'bg-white border-ink-200 text-ink-600 hover:border-ink-400'
                  }`}
                >
                  {form.is_featured === 1 ? '★ Featured on Homepage' : '☆ Mark as Featured'}
                </button>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-ink-100">
                  <button
                    type="button"
                    onClick={() => updateForm((f) => ({ ...f, is_active: 1 }))}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                      form.is_active === 1 ? 'bg-emerald-700 text-white shadow-sm' : 'text-ink-600 hover:text-ink-900'
                    }`}
                  >
                    Live on Store
                  </button>
                  <button
                    type="button"
                    onClick={() => updateForm((f) => ({ ...f, is_active: 0 }))}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                      form.is_active === 0 ? 'bg-ink-900 text-white shadow-sm' : 'text-ink-600 hover:text-ink-900'
                    }`}
                  >
                    Draft / Hidden
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Garment Title"
                  value={form.title}
                  onChange={(e) => {
                    const t = e.target.value;
                    updateForm((f) => ({
                      ...f,
                      title: t,
                      slug: isNew ? autoSlug(t) : f.slug,
                      sku_prefix: isNew && !skuManuallyEditedRef.current ? autoSku(t) : f.sku_prefix,
                    }));
                  }}
                  placeholder="e.g. Tailored Double-Breasted Virgin Wool Blazer"
                  required
                />
              </div>

              {/* Interactive Homepage Placement */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-ink-700 mb-2">Homepage Section Placement</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      ['mastery', 'Best Sellers', 'Top flagship carousel (#best-sellers)'],
                      ['style_space', 'New Arrivals', 'Seasonal new drops carousel'],
                      ['news', 'Editorial / News', 'Curated journal & spotlight picks'],
                    ] as const
                  ).map(([val, heading, sub]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateForm((f) => ({ ...f, section_group: val }))}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        form.section_group === val
                          ? 'border-ink-900 bg-ink-900 text-white shadow-sm'
                          : 'border-ink-200 bg-white text-ink-700 hover:border-ink-400'
                      }`}
                    >
                      <p className="text-xs font-semibold">{heading}</p>
                      <p className={`text-[11px] mt-0.5 ${form.section_group === val ? 'text-ink-300' : 'text-ink-500'}`}>
                        {sub}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Select
                  label="Collections"
                  value={collectionIds[0] ?? ''}
                  onChange={(e) => {
                    const primaryId = e.target.value;
                    setCollectionIds((prev) => {
                      const extras = prev.slice(1).filter((cid) => cid !== primaryId);
                      return primaryId ? [primaryId, ...extras] : extras;
                    });
                    setIsDirty(true);
                  }}
                  options={[
                    { value: '', label: 'Select collection…' },
                    ...collectionsList.map((c) => ({ value: c.id, label: c.title })),
                  ]}
                />
                {collectionsList.length > 1 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowMoreCollections((p) => !p)}
                      className="text-[11px] font-medium text-ink-500 hover:text-ink-900 underline"
                    >
                      {showMoreCollections
                        ? 'Hide extra collections'
                        : collectionIds.length > 1
                          ? `+${collectionIds.length - 1} extra collection(s) linked`
                          : '+ Assign to additional collections'}
                    </button>
                    {showMoreCollections && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {collectionsList.map((c) => {
                          const selected = collectionIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setCollectionIds((prev) =>
                                  selected ? prev.filter((cid) => cid !== c.id) : [...prev, c.id],
                                );
                                setIsDirty(true);
                              }}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                                selected
                                  ? 'bg-ink-900 text-white border-ink-900'
                                  : 'bg-white text-ink-600 border-ink-200 hover:border-ink-400'
                              }`}
                            >
                              {selected ? '✓ ' : '+ '}
                              {c.title}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Interactive Gender Segmented Pills */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1.5">Line / Gender</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Men', 'Women', 'Unisex'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => updateForm((f) => ({ ...f, gender: g }))}
                      className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                        form.gender === g
                          ? 'bg-ink-900 text-white border-ink-900'
                          : 'bg-white text-ink-700 border-ink-200 hover:border-ink-400'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Clean Collapsible Advanced Identifiers (URL Slug, SKU Prefix, Optional Tag & Badge) */}
            <div className="pt-2 border-t border-ink-100">
              <button
                type="button"
                onClick={() => setShowAdvancedIdentity((prev) => !prev)}
                className="text-xs font-medium text-ink-600 hover:text-ink-900 flex items-center gap-1.5"
              >
                <span>{showAdvancedIdentity ? '▾' : '▸'}</span>
                <span>Category, URL Handle, SKU Prefix, Capsule Tag &amp; Card Badge</span>
                <span className="text-[11px] font-mono text-ink-400 ml-1">
                  (/products/{form.slug || autoSlug(form.title) || 'slug'} · {form.sku_prefix || autoSku(form.title)})
                </span>
              </button>
              {showAdvancedIdentity && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-3 border-t border-ink-100">
                  <Select
                    label="Primary Category (optional)"
                    value={form.category_id}
                    onChange={(e) => updateForm((f) => ({ ...f, category_id: e.target.value }))}
                    options={[{ value: '', label: 'Select category…' }, ...categories.map((c) => ({ value: c.id, label: c.title }))]}
                  />
                  <Input
                    label="URL Handle (Slug)"
                    value={form.slug}
                    onChange={(e) => updateForm((f) => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                    placeholder="virgin-wool-blazer"
                  />
                  <Input
                    label="SKU Prefix"
                    value={form.sku_prefix}
                    onChange={(e) => {
                      skuManuallyEditedRef.current = true;
                      updateForm((f) => ({ ...f, sku_prefix: e.target.value.toUpperCase() }));
                    }}
                    placeholder="DD-BLZ-01"
                  />
                  <Input
                    label="Collection Tag (optional)"
                    value={form.tag}
                    onChange={(e) => updateForm((f) => ({ ...f, tag: e.target.value }))}
                    placeholder="AUTUMN / WINTER"
                  />
                  <Input
                    label="Card Pill Badge (optional)"
                    value={form.badge}
                    onChange={(e) => updateForm((f) => ({ ...f, badge: e.target.value }))}
                    placeholder="NEW or LIMITED"
                  />
                </div>
              )}
            </div>
          </Card>

          {/* SECTION 2: Selling Price, MRP & GST */}
          <Card className="p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-ink-900">2. Pricing &amp; Indian GST Rules</h2>
              <p className="text-xs text-ink-500 mt-0.5">
                All storefront prices are tax-inclusive INR. You can also set custom per-colour or per-size prices anytime.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Base Selling Price (₹ INR)"
                type="number"
                step="0.01"
                value={form.priceRupees}
                onChange={(e) => updateForm((f) => ({ ...f, priceRupees: e.target.value }))}
                placeholder="1500"
                required
              />
              <div>
                <Input
                  label="Compare / MRP Price (₹, optional)"
                  type="number"
                  step="0.01"
                  value={form.compareRupees}
                  onChange={(e) => updateForm((f) => ({ ...f, compareRupees: e.target.value }))}
                  placeholder="Optional crossed-out MRP"
                  error={
                    form.compareRupees.trim() !== '' && parseFloat(form.compareRupees) <= parseFloat(form.priceRupees || '0')
                      ? 'MRP must be greater than Base Selling Price'
                      : undefined
                  }
                />
                {discountPct > 0 && (
                  <div className="mt-1.5">
                    <Badge variant="success">Live Savings Badge: {discountPct}% OFF</Badge>
                  </div>
                )}
              </div>
              <Input
                label="HSN Code"
                value={form.hsn_code}
                onChange={(e) => updateForm((f) => ({ ...f, hsn_code: e.target.value }))}
                placeholder="6203"
              />
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1.5">GST Rate</label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { bps: 0, label: '0%' },
                    { bps: 500, label: '5%' },
                    { bps: 1200, label: '12%' },
                    { bps: 1800, label: '18%' },
                  ].map((slab) => (
                    <button
                      key={slab.bps}
                      type="button"
                      onClick={() => updateForm((f) => ({ ...f, gst_rate_bps: slab.bps }))}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                        form.gst_rate_bps === slab.bps
                          ? 'bg-ink-900 text-white border-ink-900'
                          : 'bg-white text-ink-700 border-ink-200 hover:border-ink-400'
                      }`}
                    >
                      {slab.label}
                    </button>
                  ))}
                  <input
                    type="number"
                    aria-label="Custom GST bps"
                    value={String(form.gst_rate_bps)}
                    onChange={(e) => updateForm((f) => ({ ...f, gst_rate_bps: Number(e.target.value) }))}
                    className="w-20 px-2.5 py-2 text-xs bg-white border border-ink-200 rounded-lg"
                    title="GST in basis points (1200 = 12%)"
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* SECTION 3: Unified Colour-Based Photography Studio (Model View [Unlimited] + Normal View [Unlimited]) */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink-900 flex items-center gap-2">
                  3. Colour-Based Photography Studio
                  <InfoTooltip text="Manage both Model View (person wearing the garment — unlimited per colour) and Normal View (garment-only / flat-lay / detail shots — unlimited per colour) right here." />
                </h2>
                <p className="text-xs text-ink-500 mt-0.5">
                  Pick a colour swatch below (or remove one with <strong>✕</strong>) to upload and arrange unlimited <strong>Model View</strong> and <strong>Normal View</strong> photos.
                </p>
              </div>
            </div>

            {/* Interactive Colour Bar for Photography */}
            <div className="p-3.5 rounded-xl bg-ink-50 border border-ink-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                  Managing Photos For Colour:
                </span>
                <div className="flex items-center gap-2">
                  {isNew ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowDraftColorForm((prev) => !prev)}
                    >
                      {showDraftColorForm ? 'Close Colour Form' : '+ Add Colour'}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setAddColorModal(true)}>
                      + Add Colour Option
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {(() => {
                  const baseModelCnt = gallery.filter((g) => g.kind === 'model' && g.color_name === '').length;
                  const baseNormCnt = gallery.filter((g) => g.kind === 'normal' && g.color_name === '').length;
                  const active = activePhotoColor === '';
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setActivePhotoColor('');
                        setPasteUrlKind(null);
                      }}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                        active
                          ? 'bg-ink-900 text-white border-ink-900 shadow-sm'
                          : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500'
                      }`}
                    >
                      <span>Shared / Base</span>
                      <span className={`text-[10px] font-mono ${active ? 'text-ink-300' : 'text-ink-400'}`}>
                        {baseModelCnt}M · {baseNormCnt}N
                      </span>
                    </button>
                  );
                })()}

                {activePhotoPalette.map((col) => {
                  const mCnt = gallery.filter((g) => g.kind === 'model' && sameColor(g.color_name, col.name)).length;
                  const nCnt = gallery.filter((g) => g.kind === 'normal' && sameColor(g.color_name, col.name)).length;
                  const active = sameColor(activePhotoColor, col.name);
                  return (
                    <div
                      key={col.name}
                      className={`inline-flex items-center rounded-full text-xs font-medium border transition-all ${
                        active
                          ? 'bg-ink-900 text-white border-ink-900 shadow-sm'
                          : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActivePhotoColor(col.name);
                          setPasteUrlKind(null);
                        }}
                        className="inline-flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-l-full"
                      >
                        <span className="w-3 h-3 rounded-full border border-ink-300 flex-shrink-0" style={{ backgroundColor: col.hex }} />
                        <span>{col.name}</span>
                        <span className={`text-[10px] font-mono ${active ? 'text-ink-300' : 'text-ink-400'}`}>
                          {mCnt}M · {nCnt}N
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove colour ${col.name}`}
                        title={`Remove colour ${col.name}`}
                        onClick={() => removeColorFromStudio(col.name)}
                        className={`pr-2.5 pl-1 py-1.5 rounded-r-full text-[11px] font-bold transition-colors ${
                          active ? 'text-ink-300 hover:text-red-300' : 'text-ink-400 hover:text-red-600'
                        }`}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Inline Add Colour Strip when creating a new garment */}
              {isNew && showDraftColorForm && (
                <div className="flex flex-wrap items-end gap-2.5 pt-2 border-t border-ink-200">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-600 mb-1">Swatch</label>
                    <input
                      type="color"
                      value={newDraftColorHex}
                      onChange={(e) => setNewDraftColorHex(e.target.value)}
                      className="w-9 h-9 rounded-lg border border-ink-200 cursor-pointer bg-white p-0.5"
                    />
                  </div>
                  <div className="flex-1 min-w-[160px]">
                    <Input
                      label="New Colour Name"
                      value={newDraftColorName}
                      onChange={(e) => setNewDraftColorName(e.target.value)}
                      placeholder="e.g. Sartorial Camel"
                    />
                  </div>
                  <Button size="sm" variant="primary" onClick={addDraftColor}>
                    Add Colour &amp; Manage Photos
                  </Button>
                </div>
              )}
            </div>

            {renderPhotoGalleryPanel('normal')}
            {renderPhotoGalleryPanel('model')}
          </Card>

          {/* SECTION 4: Sizes, Colours & Inventory Starter (Create) or Live Summary (Edit) */}
          {isNew ? (
            <Card className="p-6 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">4. Initial Sizes, Colours &amp; Starting Stock</h2>
                <p className="text-xs text-ink-500 mt-0.5">
                  Creates purchasable SKU combinations automatically for every colour above × every size below.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {draftColors.map((c, idx) => (
                  <div key={c.name} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-ink-50 border border-ink-200 text-xs">
                    <span className="w-3 h-3 rounded-full border border-ink-300" style={{ backgroundColor: c.hex }} />
                    <span className="font-medium text-ink-800">{c.name}</span>
                    {draftColors.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftColors((prev) => prev.filter((_, i) => i !== idx));
                          if (sameColor(activePhotoColor, c.name)) setActivePhotoColor('');
                        }}
                        className="text-ink-400 hover:text-red-600 font-bold"
                        title="Remove colour"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-sm font-medium text-ink-700">Sizes (comma-separated)</label>
                    <div className="flex gap-1.5 flex-wrap">
                      {[
                        ['S–XL', 'S, M, L, XL'],
                        ['XS–XXL', 'XS, S, M, L, XL, XXL'],
                        ['IT 46–56', 'IT 46, IT 48, IT 50, IT 52, IT 54, IT 56'],
                        ['One Size', 'One Size'],
                      ].map(([label, val]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setInitialSizesInput(val)}
                          className={`text-[11px] px-2 py-0.5 rounded border transition-colors ${
                            initialSizesInput === val
                              ? 'bg-ink-900 text-white border-ink-900'
                              : 'bg-ink-50 border-ink-200 text-ink-700 hover:border-ink-400'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    value={initialSizesInput}
                    onChange={(e) => setInitialSizesInput(e.target.value)}
                    placeholder="S, M, L, XL"
                  />
                </div>
                <Input
                  label="Opening Stock per Size"
                  type="number"
                  min="0"
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                />
              </div>
            </Card>
          ) : (
            <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">4. Variants, Sizes &amp; Custom Pricing</h2>
                <p className="text-xs text-ink-500 mt-0.5">
                  Currently <strong>{variants.length}</strong> SKU variant(s) across{' '}
                  <strong>{distinctColors.length}</strong> colour(s) and <strong>{distinctSizes.length}</strong> size(s).
                </p>
              </div>
              <Button variant="outline" onClick={() => setTab('variants')}>
                Manage Sizes, Prices &amp; Stock →
              </Button>
            </Card>
          )}

          {/* SECTION 5: Story, Fabric & Accordion Details */}
          <Card className="p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-ink-900">5. Story, Fabric &amp; Product Detail Accordions</h2>
              <p className="text-xs text-ink-500 mt-0.5">
                Editorial copy and structured bullet lists rendered inside the collapsible accordions on the Product Detail Page.
              </p>
            </div>
            <Textarea
              label="Product Description"
              value={form.description}
              onChange={(e) => updateForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              placeholder="Cut in a full-canvas silhouette from superfine virgin wool..."
            />
            <Input
              label="Material &amp; Fabric Summary"
              value={form.material}
              onChange={(e) => updateForm((f) => ({ ...f, material: e.target.value }))}
              placeholder="100% Virgin Wool · Cupro Bemberg Lining"
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-ink-100">
              <Textarea
                label="Size &amp; Fit Bullets (1 per line)"
                value={form.size_and_fit}
                onChange={(e) => updateForm((f) => ({ ...f, size_and_fit: e.target.value }))}
                rows={3}
                placeholder={'Tailored slim silhouette\nModel is 188cm wearing size M'}
              />
              <Textarea
                label="Composition &amp; Care (1 per line)"
                value={form.composition_care}
                onChange={(e) => {
                  const v = e.target.value;
                  updateForm((f) => ({ ...f, composition_care: v, care_guide: v }));
                }}
                rows={3}
                placeholder={'100% Superfine Virgin Wool\nDry clean only'}
              />
              <Textarea
                label="Shipping &amp; Returns (1 per line)"
                value={form.shipping_returns}
                onChange={(e) => updateForm((f) => ({ ...f, shipping_returns: e.target.value }))}
                rows={3}
                placeholder={'Complimentary express delivery\n14-day return window'}
              />
            </div>
          </Card>

          {/* SECTION 6: Product Visibility & Lifecycle */}
          {!isNew && id && (
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink-900">6. Product Lifecycle &amp; Safety</h3>
                  <p className="text-xs text-ink-500 mt-0.5">
                    Clone into a fresh draft or permanently remove this piece from the catalogue.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Button variant="outline" loading={duplicating} onClick={duplicateCurrentProduct}>
                    Duplicate as Draft Copy
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDeleteBlockedReason('');
                      setDeleteModalOpen(true);
                    }}
                    className="text-red-600 border-red-200 hover:bg-red-50"
                  >
                    Delete Permanently…
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'variants' && (
        <div className="space-y-5">
          {!isNew && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <p className="text-sm font-semibold text-ink-900 flex items-center gap-1.5">
                    Colour-Wise Pricing &amp; Swatches
                    <InfoTooltip text="Set custom prices and hex swatches for any colour across all its sizes. Click Overview & Colour Photography to upload Model/Normal photos per colour." />
                  </p>
                  <p className="text-xs text-ink-500">
                    Each colour can override Base Price (<strong>₹ {fmt(basePricePaise)}</strong>) or inherit it automatically.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAddColorModal(true)}>
                  + Add New Colour Option
                </Button>
              </div>

              {distinctColors.length === 0 ? (
                <p className="text-xs text-ink-500">No colour variants yet. Use &quot;+ Add New Colour Option&quot; or &quot;Size × Color Matrix&quot; below.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {distinctColors.map((col) => {
                    const colorPreviewImg =
                      gallery.find((g) => sameColor(g.color_name, col.name))?.url || form.default_img || '';
                    const currentLabel = col.pricePaise != null ? `₹ ${fmt(col.pricePaise)}` : 'Inherits base';
                    const activeHex = bulkColorHexes[col.name] ?? col.hex;
                    return (
                      <div key={col.name} className="border border-ink-200 rounded-xl p-3.5 bg-ink-50/40 space-y-2.5 min-w-0 overflow-hidden">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {colorPreviewImg && (
                              <img src={colorPreviewImg} alt="" className="w-8 h-10 rounded object-cover border border-ink-200 flex-shrink-0" />
                            )}
                            <input
                              type="color"
                              value={activeHex}
                              onChange={(e) => setBulkColorHexes((prev) => ({ ...prev, [col.name]: e.target.value }))}
                              title="Change swatch hex colour"
                              className="w-7 h-7 rounded border border-ink-300 cursor-pointer bg-white p-0.5 flex-shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="font-semibold text-sm text-ink-900 block leading-tight truncate">{col.name}</span>
                              <span className="text-[10px] font-mono text-ink-400">{activeHex}</span>
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-ink-600 flex-shrink-0">{currentLabel}</span>
                        </div>

                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            step="1"
                            placeholder={`Base ₹${form.priceRupees || '0'}`}
                            value={bulkColorPrices[col.name] ?? (col.pricePaise != null ? String(col.pricePaise / 100) : '')}
                            onChange={(e) => setBulkColorPrices((prev) => ({ ...prev, [col.name]: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={savingVariants}
                            onClick={() => applyQuickColorPrice(col.name, col.hex)}
                          >
                            Apply Price
                          </Button>
                        </div>

                        <div className="flex gap-1.5 items-center pt-1 border-t border-ink-100">
                          <input
                            type="text"
                            placeholder="Rename colour…"
                            value={renameColors[col.name] ?? ''}
                            onChange={(e) => setRenameColors((prev) => ({ ...prev, [col.name]: e.target.value }))}
                            className="w-full px-2 py-1 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!(renameColors[col.name] ?? '').trim()}
                            loading={savingVariants}
                            onClick={() => renameColorOption(col.name)}
                          >
                            Rename
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={savingVariants}
                            onClick={() => setConfirmRemoveColor(col.name)}
                            className="text-red-500 hover:bg-red-50 px-2"
                            title={`Remove colour ${col.name}`}
                          >
                            ✕
                          </Button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setActivePhotoColor(col.name);
                            setTab('details');
                          }}
                          className="w-full text-center text-[11px] font-medium py-1.5 rounded-lg border border-ink-200 bg-white hover:border-ink-900 text-ink-700 transition-colors"
                        >
                          Manage {col.name} Photos →
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {!isNew && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <p className="text-sm font-semibold text-ink-900 flex items-center gap-1.5">
                    Size-Wise Pricing &amp; Size Options
                    <InfoTooltip text="Set a price for a size across all colours in one click. Leave empty to inherit base product price." />
                  </p>
                  <p className="text-xs text-ink-500">
                    Base price: <strong>₹ {fmt(basePricePaise)}</strong>
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAddSizeModal(true)}>
                  + Add Size (All Colours)
                </Button>
              </div>
              {distinctSizes.length === 0 ? (
                <p className="text-xs text-ink-500">No sizes configured yet.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {distinctSizes.map((sz) => {
                    const firstMatch = variants.find((v) => v.size === sz);
                    const currentLabel = firstMatch?.price_paise != null ? `₹ ${fmt(firstMatch.price_paise)}` : 'Inherits base';
                    return (
                      <div key={sz} className="border border-ink-200 rounded-xl p-3 bg-ink-50/40 space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <span className="font-semibold text-sm text-ink-900 block leading-tight">Size {sz}</span>
                            <span className="text-[10px] text-ink-500">{currentLabel}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveSize(sz)}
                            title={`Remove size ${sz}`}
                            className="text-xs text-red-500 hover:bg-red-50 rounded px-1.5 py-0.5"
                          >
                            ✕
                          </button>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            step="1"
                            placeholder={form.priceRupees || 'Base ₹'}
                            value={bulkSizePrices[sz] ?? (firstMatch?.price_paise != null ? String(firstMatch.price_paise / 100) : '')}
                            onChange={(e) => setBulkSizePrices((prev) => ({ ...prev, [sz]: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                          />
                          <Button size="sm" variant="secondary" loading={savingVariants} onClick={() => applyQuickSizePrice(sz)}>
                            Set
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {/* Variant Matrix Table */}
          <Card padding={false}>
            <div className="p-4 border-b border-ink-100 flex flex-wrap justify-between items-center gap-3">
              <div>
                <p className="text-sm font-semibold text-ink-900">Variant Inventory Matrix</p>
                <p className="text-xs text-ink-500">Edit individual variant pricing, MRP, or stock directly below.</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {dirtyCount > 0 && (
                  <Button size="sm" loading={savingVariants} onClick={saveAllVariantEdits}>
                    Save {dirtyCount} Edited Row{dirtyCount > 1 ? 's' : ''}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setMatrixModal(true)} disabled={isNew}>
                  Generate Matrix
                </Button>
                <Button size="sm" onClick={() => setVariantModal(true)} disabled={isNew}>
                  + Add Single Variant
                </Button>
              </div>
            </div>
            {isNew && (
              <div className="p-6 text-sm text-ink-600">
                Save the product on <strong>Overview &amp; Colour Photography</strong> first to unlock granular per-variant price overrides. Your initial colours &amp; sizes are configured there automatically.
              </div>
            )}
            {!isNew && variants.length === 0 && (
              <p className="p-6 text-sm text-ink-500 text-center">
                No variants yet. Click <strong>Generate Matrix</strong> to create colours × sizes in seconds.
              </p>
            )}
            {variants.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-ink-50 border-b border-ink-200">
                      {['SKU', 'Colour & Swatch', 'Size', 'Custom Price (₹)', 'MRP (₹)', 'Stock', 'Reserved', 'Active', ''].map((h) => (
                        <th key={h} className="text-left py-2.5 px-3 text-xs font-semibold text-ink-500 uppercase tracking-wider">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {variants.map((v) => {
                      const d = variantDrafts[v.id] ?? {
                        color_name: String(v.color_name ?? v.color ?? 'Default'),
                        color_hex: String(v.color_hex || '#111111'),
                        priceRupees: v.price_paise != null ? String(v.price_paise / 100) : '',
                        compareRupees: v.compare_paise != null ? String(v.compare_paise / 100) : '',
                        stock: String(v.stock),
                        is_active: v.is_active ? 1 : 0,
                      };
                      const reserved = v.reserved_stock ?? v.reserved ?? 0;
                      const isCustom = d.priceRupees.trim() !== '';
                      return (
                        <tr key={v.id} className={d.dirty ? 'bg-amber-50/40' : 'hover:bg-ink-50/50'}>
                          <td className="py-2.5 px-3 font-mono text-xs text-ink-700">{v.sku}</td>
                          <td className="py-2.5 px-3 text-ink-800">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={d.color_hex || '#111111'}
                                onChange={(e) => updateDraft(v.id, { color_hex: e.target.value })}
                                className="w-6 h-6 rounded border border-ink-300 cursor-pointer bg-white p-0.5 flex-shrink-0"
                              />
                              <input
                                type="text"
                                value={d.color_name}
                                onChange={(e) => updateDraft(v.id, { color_name: e.target.value })}
                                className="w-28 px-2 py-1 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-ink-900">{v.size}</td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                placeholder={`Base (${form.priceRupees || '0'})`}
                                value={d.priceRupees}
                                onChange={(e) => updateDraft(v.id, { priceRupees: e.target.value })}
                                className="w-28 px-2.5 py-1.5 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                              />
                              <Badge variant={isCustom ? 'gold' : 'default'}>{isCustom ? 'Custom' : 'Base'}</Badge>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              step="0.01"
                              placeholder={form.compareRupees || '—'}
                              value={d.compareRupees}
                              onChange={(e) => updateDraft(v.id, { compareRupees: e.target.value })}
                              className="w-24 px-2.5 py-1.5 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={reserved}
                              value={d.stock}
                              onChange={(e) => updateDraft(v.id, { stock: e.target.value })}
                              className="w-20 px-2.5 py-1.5 text-xs bg-white border border-ink-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-ink-900"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-xs text-ink-500">{reserved}</td>
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={d.is_active === 1}
                              onChange={(e) => updateDraft(v.id, { is_active: e.target.checked ? 1 : 0 })}
                              className="w-4 h-4 rounded text-ink-900"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmDeleteVariantId(v.id)}
                              className="text-red-500 hover:bg-red-50"
                            >
                              Remove
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'cross_sells' && (
        <div className="max-w-4xl">
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink-900">Style It With &amp; Related Suggestions</p>
                <p className="text-xs text-ink-500">
                  Choose pieces to merchandise on this product&apos;s detail page.
                </p>
              </div>
              <Button size="sm" loading={savingCrossSells} disabled={isNew} onClick={saveCrossSells}>
                Save Cross-Sells ({crossSells.length})
              </Button>
            </div>
            {isNew ? (
              <p className="text-sm text-ink-500">Create the product first, then link styling recommendations.</p>
            ) : (
              <>
                <Input
                  placeholder="Search catalogue products to link…"
                  value={crossSellSearch}
                  onChange={(e) => setCrossSellSearch(e.target.value)}
                />
                <div className="divide-y divide-ink-100 border border-ink-200 rounded-xl max-h-[420px] overflow-y-auto">
                  {allProducts
                    .filter((p) => {
                      const q = crossSellSearch.trim().toLowerCase();
                      return !q || p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q);
                    })
                    .map((p) => {
                      const isStyle = crossSells.some((x) => x.target_product_id === p.id && x.relation_type === 'style_it_with');
                      const isRelated = crossSells.some((x) => x.target_product_id === p.id && x.relation_type === 'related');
                      return (
                        <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-ink-50/50">
                          <div className="flex items-center gap-3 min-w-0">
                            {p.default_img && <img src={p.default_img} alt="" className="w-9 h-11 rounded object-cover border border-ink-200 flex-shrink-0" />}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ink-900 truncate">{p.title}</p>
                              <p className="text-xs text-ink-400 font-mono">₹ {fmt(p.price_paise)} · /{p.slug}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleCrossSell(p.id, 'style_it_with')}
                              className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors ${
                                isStyle ? 'bg-ink-900 text-white border-ink-900' : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500'
                              }`}
                            >
                              {isStyle ? '✓ Style It With' : '+ Style It With'}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCrossSell(p.id, 'related')}
                              className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors ${
                                isRelated ? 'bg-gold-600 text-white border-gold-600' : 'bg-white text-ink-700 border-ink-200 hover:border-ink-500'
                              }`}
                            >
                              {isRelated ? '✓ Related' : '+ Related'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      {/* Media Library Picker for Model / Normal galleries */}
      <MediaPickerModal
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        title={
          pickerTarget?.kind === 'model'
            ? `Add Model View Photo (${pickerTarget.colorName || 'Shared'})`
            : `Add Normal / Garment View Photo (${pickerTarget?.colorName || 'Shared'})`
        }
        uploadFolder="products"
        nameHint={form.slug || form.title || undefined}
        onSelect={(asset) => {
          if (!pickerTarget) return;
          addImagesForColor(pickerTarget.kind, pickerTarget.colorName, [asset.url]);
          setPickerTarget(null);
        }}
      />

      {/* Add New Colour Modal */}
      <Modal
        open={addColorModal}
        onClose={() => setAddColorModal(false)}
        title="Add New Colour Option (Across All Sizes)"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddColorModal(false)}>Cancel</Button>
            <Button loading={savingVariants} onClick={addNewColorAcrossSizes}>Add Colour Option</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Colour Name"
              value={newColorForm.name}
              onChange={(e) => setNewColorForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Sartorial Camel"
              required
            />
            <div>
              <label className="block text-xs font-medium text-ink-700 mb-1.5">Swatch Hex</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={newColorForm.hex}
                  onChange={(e) => setNewColorForm((f) => ({ ...f, hex: e.target.value }))}
                  className="w-9 h-9 rounded border border-ink-200 cursor-pointer"
                />
                <input
                  value={newColorForm.hex}
                  onChange={(e) => setNewColorForm((f) => ({ ...f, hex: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-ink-200 rounded-lg"
                />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Custom Price for Colour (₹, optional)"
              type="number"
              step="0.01"
              value={newColorForm.priceRupees}
              onChange={(e) => setNewColorForm((f) => ({ ...f, priceRupees: e.target.value }))}
              placeholder={`Base (₹${form.priceRupees || '0'})`}
            />
            <Input
              label="Opening Stock per Size"
              type="number"
              min="0"
              value={newColorForm.stock}
              onChange={(e) => setNewColorForm((f) => ({ ...f, stock: e.target.value }))}
            />
          </div>
          <p className="text-xs text-ink-500">
            After creating the colour, you can immediately upload unlimited Model View and Normal View photos in <strong>Overview &amp; Colour Photography</strong>.
          </p>
        </div>
      </Modal>

      {/* Add New Size Modal */}
      <Modal
        open={addSizeModal}
        onClose={() => setAddSizeModal(false)}
        title="Add New Size (Across All Colours)"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddSizeModal(false)}>Cancel</Button>
            <Button loading={savingVariants} onClick={addNewSizeAcrossColors}>Add Size</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Size Label"
            value={newSizeForm.size}
            onChange={(e) => setNewSizeForm((f) => ({ ...f, size: e.target.value }))}
            placeholder="e.g. XXL, IT 56, 36"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Custom Price (₹, optional)"
              type="number"
              step="0.01"
              value={newSizeForm.priceRupees}
              onChange={(e) => setNewSizeForm((f) => ({ ...f, priceRupees: e.target.value }))}
              placeholder={`Base ₹${form.priceRupees || '0'}`}
            />
            <Input
              label="Initial Stock per Colour"
              type="number"
              min="0"
              value={newSizeForm.stock}
              onChange={(e) => setNewSizeForm((f) => ({ ...f, stock: e.target.value }))}
            />
          </div>
        </div>
      </Modal>

      {/* Add Single Variant Modal */}
      <Modal
        open={variantModal}
        onClose={() => setVariantModal(false)}
        title="Add Size / Colour Variant"
        footer={
          <>
            <Button variant="outline" onClick={() => setVariantModal(false)}>Cancel</Button>
            <Button onClick={addVariant}>Add Variant</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="SKU" value={variantForm.sku} onChange={(e) => setVariantForm((f) => ({ ...f, sku: e.target.value.toUpperCase() }))} placeholder={`${form.sku_prefix || 'DD'}-BLK-M`} required />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Colour Name" value={variantForm.color_name} onChange={(e) => setVariantForm((f) => ({ ...f, color_name: e.target.value }))} />
            <div>
              <label className="block text-xs font-medium text-ink-700 mb-1.5">Swatch Hex</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={variantForm.color_hex}
                  onChange={(e) => setVariantForm((f) => ({ ...f, color_hex: e.target.value }))}
                  className="w-9 h-9 rounded border border-ink-200 cursor-pointer"
                />
                <input
                  value={variantForm.color_hex}
                  onChange={(e) => setVariantForm((f) => ({ ...f, color_hex: e.target.value }))}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-ink-200 rounded-lg"
                />
              </div>
            </div>
            <Input label="Size" value={variantForm.size} onChange={(e) => setVariantForm((f) => ({ ...f, size: e.target.value }))} placeholder="M / IT 48" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Custom Price (₹)"
              type="number"
              step="0.01"
              value={variantForm.priceRupees}
              onChange={(e) => setVariantForm((f) => ({ ...f, priceRupees: e.target.value }))}
              placeholder={`Base: ${form.priceRupees}`}
            />
            <Input
              label="Compare / MRP (₹)"
              type="number"
              step="0.01"
              value={variantForm.compareRupees}
              onChange={(e) => setVariantForm((f) => ({ ...f, compareRupees: e.target.value }))}
              placeholder="Optional"
            />
            <Input label="Initial Stock" type="number" value={variantForm.stock} onChange={(e) => setVariantForm((f) => ({ ...f, stock: e.target.value }))} />
          </div>
        </div>
      </Modal>

      {/* Bulk Matrix Generator Modal */}
      <Modal
        open={matrixModal}
        onClose={() => setMatrixModal(false)}
        title="Generate Size × Colour Matrix"
        wide
        footer={
          <>
            <Button variant="outline" onClick={() => setMatrixModal(false)}>Cancel</Button>
            <Button loading={savingVariants} onClick={generateMatrix}>
              Generate {parsedMatrixSizes.length * matrixColors.length} Variant(s)
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-ink-700">Sizes (comma-separated)</label>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setMatrixSizesInput('XS, S, M, L, XL, XXL')} className="text-[11px] px-2 py-0.5 rounded bg-ink-100 hover:bg-ink-200 text-ink-700">XS–XXL</button>
                <button type="button" onClick={() => setMatrixSizesInput('46, 48, 50, 52, 54, 56')} className="text-[11px] px-2 py-0.5 rounded bg-ink-100 hover:bg-ink-200 text-ink-700">IT 46–56</button>
                <button type="button" onClick={() => setMatrixSizesInput('28, 30, 32, 34, 36, 38')} className="text-[11px] px-2 py-0.5 rounded bg-ink-100 hover:bg-ink-200 text-ink-700">Waist 28–38</button>
              </div>
            </div>
            <Input value={matrixSizesInput} onChange={(e) => setMatrixSizesInput(e.target.value)} placeholder="S, M, L, XL, XXL" />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-ink-700">Colours</label>
              <button
                type="button"
                onClick={() => setMatrixColors((c) => [...c, { name: 'Ivory', hex: '#F4F1EA' }])}
                className="text-xs font-medium text-gold-700 hover:underline"
              >
                + Add Colour
              </button>
            </div>
            <div className="space-y-2">
              {matrixColors.map((col, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="color"
                    value={col.hex}
                    onChange={(e) => setMatrixColors((cs) => cs.map((x, i) => (i === idx ? { ...x, hex: e.target.value } : x)))}
                    className="w-9 h-9 rounded border border-ink-200 cursor-pointer"
                  />
                  <input
                    value={col.name}
                    onChange={(e) => setMatrixColors((cs) => cs.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                    placeholder="Colour name"
                    className="flex-1 px-3 py-2 text-sm border border-ink-200 rounded-lg"
                  />
                  {matrixColors.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMatrixColors((cs) => cs.filter((_, i) => i !== idx))}
                      className="text-xs text-red-500 px-2 py-1 hover:bg-red-50 rounded"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <Input label="Initial Stock per Variant" type="number" min="0" value={matrixStock} onChange={(e) => setMatrixStock(e.target.value)} />

          {matrixColors.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-ink-700 mb-2">
                Optional Per-Colour Price Overrides (₹)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {matrixColors
                  .filter((c) => c.name.trim())
                  .map((col) => (
                    <div key={col.name} className="flex items-center gap-2 bg-ink-50 px-3 py-2 rounded-lg border border-ink-200">
                      <span className="w-3 h-3 rounded-full border border-ink-300 flex-shrink-0" style={{ backgroundColor: col.hex }} />
                      <span className="text-xs font-semibold text-ink-800 truncate">{col.name}</span>
                      <input
                        type="number"
                        step="1"
                        placeholder={`₹${form.priceRupees || 'Base'}`}
                        value={matrixColorPrices[col.name] ?? ''}
                        onChange={(e) => setMatrixColorPrices((prev) => ({ ...prev, [col.name]: e.target.value }))}
                        className="w-full px-2 py-1 text-xs bg-white border border-ink-200 rounded"
                      />
                    </div>
                  ))}
              </div>
            </div>
          )}

          {parsedMatrixSizes.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-ink-700 mb-2">
                Optional Per-Size Price Overrides (₹)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {parsedMatrixSizes.map((sz) => (
                  <div key={sz} className="flex items-center gap-2 bg-ink-50 px-3 py-2 rounded-lg border border-ink-200">
                    <span className="text-xs font-semibold text-ink-800 w-10">{sz}</span>
                    <input
                      type="number"
                      step="1"
                      placeholder={`₹${form.priceRupees || 'Base'}`}
                      value={matrixSizePrices[sz] ?? ''}
                      onChange={(e) => setMatrixSizePrices((prev) => ({ ...prev, [sz]: e.target.value }))}
                      className="w-full px-2 py-1 text-xs bg-white border border-ink-200 rounded"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Interactive ConfirmModals (No browser window.confirm popups!) */}
      <ConfirmModal
        open={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        title="Discard Unsaved Changes?"
        confirmLabel="Discard &amp; Leave"
        cancelLabel="Keep Editing"
        variant="primary"
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          navigate('/catalog/products');
        }}
        description="You have unsaved changes on this garment. Leaving now will discard them."
      />

      <ConfirmModal
        open={Boolean(confirmRemoveColor)}
        onClose={() => !savingVariants && setConfirmRemoveColor(null)}
        title={`Remove Colour "${confirmRemoveColor ?? ''}"?`}
        confirmLabel="Remove Colour"
        variant="danger"
        loading={savingVariants}
        onConfirm={confirmRemoveColorExec}
        description={`Remove all variants of "${confirmRemoveColor ?? ''}"? Any variant with past customer orders will be safely deactivated instead of deleted.`}
      />

      <ConfirmModal
        open={Boolean(confirmRemoveSize)}
        onClose={() => !savingVariants && setConfirmRemoveSize(null)}
        title={`Remove Size "${confirmRemoveSize ?? ''}"?`}
        confirmLabel="Remove Size"
        variant="danger"
        loading={savingVariants}
        onConfirm={confirmRemoveSizeExec}
        description={`Remove size "${confirmRemoveSize ?? ''}" across all colours? Any variant with past customer orders will be safely deactivated.`}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteVariantId)}
        onClose={() => !savingVariants && setConfirmDeleteVariantId(null)}
        title="Remove Variant?"
        confirmLabel="Remove Variant"
        variant="danger"
        loading={savingVariants}
        onConfirm={confirmDeleteVariantExec}
        description="Delete this size/colour variant (or deactivate it if linked to historical orders)?"
      />

      <ConfirmModal
        open={deleteModalOpen}
        onClose={() => !deleting && !archiving && setDeleteModalOpen(false)}
        title="Delete Product Permanently"
        confirmLabel="Delete Permanently"
        variant="danger"
        loading={deleting}
        secondaryAction={
          deleteBlockedReason
            ? { label: 'Archive Instead', onClick: archiveInsteadOfDelete, loading: archiving }
            : undefined
        }
        onConfirm={confirmDeleteProduct}
        description={
          <div className="space-y-3">
            <p>
              Permanently remove <strong>{form.title || id}</strong> along with all its size/colour variants and gallery mapping? This action cannot be undone.
            </p>
            {deleteBlockedReason && <AlertBanner variant="warning" message={deleteBlockedReason} />}
          </div>
        }
      />
    </div>
  );
}
