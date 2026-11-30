import { useState, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { collections as colApi, products as productsApi } from '../../lib/api';
import { PageHeader, Button, Card, Modal, ConfirmModal, AlertBanner, Input, Textarea, Badge } from '../../components/ui';
import { ImageUrlField } from '../../components/MediaPickerModal';

interface NormalizedCollection {
  id: string;
  slug: string;
  title: string;
  eyebrow: string;
  description: string;
  heroImage: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

function SortableCollectionRow({
  col,
  index,
  total,
  reordering,
  onMove,
  onEdit,
  onAssign,
  onDelete,
}: {
  col: NormalizedCollection;
  index: number;
  total: number;
  reordering: boolean;
  onMove: (index: number, delta: -1 | 1) => void;
  onEdit: (col: NormalizedCollection) => void;
  onAssign: (id: string) => void;
  onDelete: (col: NormalizedCollection) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-4 py-3.5 border-b border-ink-100 last:border-b-0 bg-white transition-colors ${
        isDragging ? 'shadow-xl ring-1 ring-gold-400 bg-gold-50/30 rounded-xl' : 'hover:bg-ink-50/40'
      }`}
    >
      {/* Drag Handle + Priority Rank */}
      <div className="flex items-center gap-2.5 sm:w-28 shrink-0">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="p-1.5 text-ink-400 hover:text-ink-900 cursor-grab active:cursor-grabbing rounded hover:bg-ink-100 transition-colors"
          aria-label={`Drag to reorder ${col.title}`}
          title="Drag up or down to change priority"
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="5.5" cy="3.5" r="1.2" />
            <circle cx="10.5" cy="3.5" r="1.2" />
            <circle cx="5.5" cy="8" r="1.2" />
            <circle cx="10.5" cy="8" r="1.2" />
            <circle cx="5.5" cy="12.5" r="1.2" />
            <circle cx="10.5" cy="12.5" r="1.2" />
          </svg>
        </button>

        <span
          className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold ${
            index < 6 && col.isActive
              ? 'bg-ink-900 text-white'
              : 'bg-ink-100 text-ink-600'
          }`}
          title={index < 6 && col.isActive ? `Homepage Big Grid Slot #${index + 1}` : `Priority #${index + 1}`}
        >
          #{index + 1}
        </span>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0 || reordering}
            onClick={() => onMove(index, -1)}
            className="p-1 text-ink-500 hover:text-ink-900 disabled:opacity-25 disabled:cursor-not-allowed rounded hover:bg-ink-100 transition-colors"
            aria-label={`Move ${col.title} up`}
            title="Move up (higher priority)"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
            </svg>
          </button>
          <button
            type="button"
            disabled={index === total - 1 || reordering}
            onClick={() => onMove(index, 1)}
            className="p-1 text-ink-500 hover:text-ink-900 disabled:opacity-25 disabled:cursor-not-allowed rounded hover:bg-ink-100 transition-colors"
            aria-label={`Move ${col.title} down`}
            title="Move down (lower priority)"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Collection Thumbnail + Title */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {col.heroImage && (
          <img
            src={col.heroImage}
            alt=""
            className="w-11 h-11 rounded-lg object-cover border border-ink-200 bg-ink-50 shrink-0"
          />
        )}
        <div className="min-w-0">
          <p className="font-medium text-ink-900 truncate">{col.title}</p>
          <p className="text-xs text-ink-500 truncate">{col.eyebrow}</p>
        </div>
      </div>

      {/* Handle */}
      <div className="sm:w-52 shrink-0">
        <code className="text-xs bg-ink-100 px-2 py-0.5 rounded text-ink-700 break-all">
          /collections/{col.slug}
        </code>
      </div>

      {/* Pieces */}
      <div className="sm:w-16 text-xs text-ink-600 shrink-0">
        <span className="sm:hidden text-ink-400 mr-1">Pieces:</span>
        {col.productCount}
      </div>

      {/* Status */}
      <div className="sm:w-20 shrink-0">
        <Badge variant={col.isActive ? 'success' : 'default'}>{col.isActive ? 'Active' : 'Inactive'}</Badge>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 sm:justify-end shrink-0">
        <Button size="sm" variant="ghost" onClick={() => onEdit(col)}>
          Edit
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAssign(col.id)}>
          Assign Products
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDelete(col)} className="text-red-500 hover:bg-red-50">
          Delete
        </Button>
      </div>
    </div>
  );
}

export default function CollectionsPage() {
  const [cols, setCols] = useState<NormalizedCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [modal, setModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<NormalizedCollection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', slug: '', eyebrow: 'Curated Capsule', description: '', heroImage: '/images/category-abiti.jpg', isActive: true });
  const [products, setProducts] = useState<Record<string, unknown>[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [assignTarget, setAssignTarget] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const autoSlug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  const load = () => {
    setLoading(true);
    colApi
      .list()
      .then((r) => {
        if (r.success && r.data) {
          const raw = r.data as unknown;
          const arr = (Array.isArray(raw) ? raw : (raw as { items?: Record<string, unknown>[] }).items ?? []) as Record<string, unknown>[];
          setCols(
            arr.map((c, idx) => ({
              id: String(c.id ?? ''),
              slug: String(c.slug ?? c.handle ?? ''),
              title: String(c.title ?? ''),
              eyebrow: String(c.eyebrow ?? 'Curated Capsule'),
              description: String(c.description ?? ''),
              heroImage: String(c.heroImage ?? c.hero_image ?? ''),
              sortOrder: Number(c.sortOrder ?? c.sort_order ?? idx + 1),
              isActive: Boolean(c.isActive ?? c.is_active ?? true),
              productCount: Number(c.productCount ?? c.product_count ?? 0),
            })),
          );
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };
  useEffect(load, []);

  const persistOrder = async (nextOrder: NormalizedCollection[], previousOrder: NormalizedCollection[]) => {
    setCols(nextOrder.map((c, idx) => ({ ...c, sortOrder: idx + 1 })));
    setReordering(true);
    setPageError('');
    try {
      const res = await colApi.reorder(nextOrder.map((c) => c.id));
      if (!res.success) {
        setCols(previousOrder);
        setPageError(res.error?.message ?? 'Failed to save collection priority order.');
        return;
      }
      setNotice('Collection priority order updated — Homepage Big Grid & Collections page synced live.');
    } catch {
      setCols(previousOrder);
      setPageError('Network error while saving collection priority order.');
    } finally {
      setReordering(false);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = cols.findIndex((c) => c.id === active.id);
    const newIdx = cols.findIndex((c) => c.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const nextOrder = arrayMove(cols, oldIdx, newIdx);
    void persistOrder(nextOrder, cols);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= cols.length) return;
    const nextOrder = arrayMove(cols, index, target);
    void persistOrder(nextOrder, cols);
  };

  const openAssign = async (id: string) => {
    setAssignTarget(id);
    const [pRes, colRes] = await Promise.all([productsApi.list({ status: 'active' }), colApi.get(id)]);
    if (pRes.success && pRes.data) setProducts((pRes.data.items ?? []) as Record<string, unknown>[]);
    if (colRes.success && colRes.data) {
      const existingProds = ((colRes.data as { products?: Array<{ id: string }> }).products ?? []).map((p) => p.id);
      setSelectedProductIds(existingProds);
    } else {
      setSelectedProductIds([]);
    }
    setAssignModal(true);
  };

  const saveCollection = async () => {
    const cleanSlug = autoSlug(form.slug || form.title);
    if (!form.title.trim() || !cleanSlug) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        slug: cleanSlug,
        title: form.title.trim(),
        eyebrow: form.eyebrow.trim() || 'Curated Capsule',
        description: form.description.trim(),
        heroImage: form.heroImage.trim() || '/images/category-abiti.jpg',
        isActive: form.isActive ? 1 : 0,
      };
      const res = editId ? await colApi.update(editId, payload) : await colApi.create(payload);
      if (!res.success) {
        setError(res.error?.message ?? 'Save failed');
        return;
      }
      setModal(false);
      setNotice(editId ? `Collection "${payload.title}" updated.` : `Collection "${payload.title}" created.`);
      load();
    } finally {
      setSaving(false);
    }
  };

  const saveAssign = async () => {
    if (!assignTarget) return;
    setPageError('');
    setNotice('');
    const res = await colApi.assignProducts(assignTarget, selectedProductIds);
    if (!res.success) {
      setPageError(res.error?.message ?? 'Failed to assign products.');
      return;
    }
    setAssignModal(false);
    setNotice(`Updated collection product assignments (${selectedProductIds.length} pieces).`);
    load();
  };

  const confirmDel = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError('');
    setNotice('');
    try {
      const res = await colApi.delete(deleteTarget.id);
      if (!res.success) {
        setPageError(res.error?.message ?? 'Failed to delete collection.');
        return;
      }
      const title = deleteTarget.title;
      setDeleteTarget(null);
      setNotice(`Collection "${title}" deleted.`);
      load();
    } finally {
      setDeleting(false);
    }
  };

  const openEdit = (c: NormalizedCollection) => {
    setForm({
      title: c.title,
      slug: autoSlug(c.slug || c.title),
      eyebrow: c.eyebrow,
      description: c.description,
      heroImage: c.heroImage,
      isActive: c.isActive,
    });
    setEditId(c.id);
    setError('');
    setModal(true);
  };

  return (
    <div>
      <PageHeader
        title="Collections"
        description="Drag collections up or down (or use ↑ / ↓) to set storefront priority. Active collections #1–#6 power the Homepage Big 3×2 Grid in exact order."
        feedback={
          pageError
            ? { type: 'error', message: pageError, onDismiss: () => setPageError('') }
            : notice
              ? { type: 'success', message: notice, onDismiss: () => setNotice('') }
              : null
        }
        actions={
          <Button
            onClick={() => {
              setForm({ title: '', slug: '', eyebrow: 'Curated Capsule', description: '', heroImage: '/images/category-abiti.jpg', isActive: true });
              setEditId(null);
              setError('');
              setModal(true);
            }}
          >
            + New Collection
          </Button>
        }
      />

      <div className="space-y-3 mb-4">
        <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />
        <AlertBanner variant="error" message={pageError} onDismiss={() => setPageError('')} />
      </div>

      <Card padding={false}>
        {/* Column Header Bar */}
        <div className="hidden sm:flex items-center gap-4 px-4 py-3 border-b border-ink-200 bg-ink-50/70 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
          <div className="w-28 shrink-0">Priority</div>
          <div className="flex-1">Collection</div>
          <div className="w-52 shrink-0">Handle</div>
          <div className="w-16 shrink-0">Pieces</div>
          <div className="w-20 shrink-0">Status</div>
          <div className="w-60 shrink-0 text-right">Actions</div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-ink-500 animate-pulse">Loading collections…</div>
        ) : cols.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-500">No collections yet. Click &ldquo;+ New Collection&rdquo; to create one.</div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={cols.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <div>
                {cols.map((c, idx) => (
                  <SortableCollectionRow
                    key={c.id}
                    col={c}
                    index={idx}
                    total={cols.length}
                    reordering={reordering}
                    onMove={handleMove}
                    onEdit={openEdit}
                    onAssign={openAssign}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editId ? 'Edit Collection' : 'Create Collection'}
        footer={
          <>
            <Button variant="outline" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={saveCollection}>
              Save Collection
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value, slug: editId ? f.slug : autoSlug(e.target.value) }))}
          />
          <Input
            label="Handle (Slug)"
            value={form.slug}
            onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') }))}
            hint="URL-safe lowercase handle, e.g. denim-hoodies"
          />
          <Input label="Eyebrow" value={form.eyebrow} onChange={(e) => setForm((f) => ({ ...f, eyebrow: e.target.value }))} />
          <Textarea label="Description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={3} />
          <ImageUrlField label="Hero Banner Image" value={form.heroImage} onChange={(url) => setForm((f) => ({ ...f, heroImage: url }))} />
          <label className="flex items-center gap-2 text-sm font-medium text-ink-700 cursor-pointer">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="accent-gold-500" />
            Active (visible to customers)
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </Modal>

      <Modal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title="Assign Products to Collection"
        wide
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignModal(false)}>
              Cancel
            </Button>
            <Button onClick={saveAssign}>Save Assignment</Button>
          </>
        }
      >
        <p className="text-sm text-ink-500 mb-3">Select products to include in this collection.</p>
        <div className="space-y-1 max-h-80 overflow-y-auto border border-ink-200 rounded-xl p-3">
          {products.map((p) => (
            <label key={String(p.id)} className="flex items-center gap-3 p-2 hover:bg-ink-50 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={selectedProductIds.includes(String(p.id))}
                onChange={(e) =>
                  setSelectedProductIds((ids) => (e.target.checked ? [...ids, String(p.id)] : ids.filter((id) => id !== String(p.id))))
                }
                className="accent-gold-500"
              />
              <span className="text-sm text-ink-900">{String(p.title ?? p.name ?? '')}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-500 mt-2">{selectedProductIds.length} selected</p>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Collection"
        description={<p>Permanently delete collection <strong>{deleteTarget?.title}</strong>?</p>}
        confirmLabel="Delete Collection"
        loading={deleting}
        onConfirm={confirmDel}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
