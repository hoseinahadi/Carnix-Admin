'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { AdminImage } from './AdminImage';
import { useToast } from './Toast';
import styles from './ProductEditorGallery.module.css';

export type GalleryImage = {
  id: number;
  url: string;
  src: string;
  title: string;
  altText: string;
  isMain: boolean;
  order: number;
};

type Props = {
  productId: number;
  images: GalleryImage[];
  loading: boolean;
  error: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onDirty: (dirty: boolean) => void;
  readImages: () => Promise<GalleryImage[]>;
  uploadImage: (file: File, productId: number) => Promise<string>;
  onSetMain: (id: number) => void;
  onDelete: (id: number) => void;
};
type ImageText = Pick<GalleryImage, 'title' | 'altText'>;
type QueuedImage = { id: number; file: File; url?: string };

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxImageSize = 5 * 1024 * 1024;

export function ProductEditorGallery({ productId, images, loading, error, busy, onBusy, onDirty, readImages, uploadImage, onSetMain, onDelete }: Props) {
  const { show } = useToast();
  const [queue, setQueue] = useState<QueuedImage[]>([]);
  const [drafts, setDrafts] = useState<Record<number, ImageText>>({});
  const [notice, setNotice] = useState('');
  const sequence = useRef(0);
  const operation = useRef(false);
  const remaining = images.filter(image => !image.isMain);
  const dirty = Boolean(queue.length || Object.keys(drafts).length);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  const readAgain = () => { void readImages().catch(() => undefined); };

  function choose(files: FileList | null) {
    const accepted: QueuedImage[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files ?? [])) {
      const supported = allowedTypes.has(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
      if (!supported || file.size <= 0 || file.size > maxImageSize) rejected.push(file.name);
      else accepted.push({ id: ++sequence.current, file });
    }
    setNotice(rejected.length ? `این فایل‌ها پذیرفته نشدند: ${rejected.join('، ')}. فقط JPEG، PNG و WebP تا ۵ مگابایت.` : '');
    setQueue(current => [...current, ...accepted]);
  }

  async function change(action: () => Promise<void>, success: string) {
    if (busy || loading || operation.current) return;
    operation.current = true;
    onBusy(true);
    try {
      await action();
      await readImages();
      show(success);
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'عملیات گالری ناموفق بود.', 'error');
    } finally {
      operation.current = false;
      onBusy(false);
    }
  }

  async function upload() {
    if (!queue.length || busy || loading || operation.current) return;
    operation.current = true;
    onBusy(true);
    setNotice('');
    let completed = 0;
    try {
      const gallery = await readImages();
      let nextOrder = Math.max(0, ...gallery.map(image => image.order)) + 1;
      for (const item of queue) {
        const url = item.url ?? await uploadImage(item.file, productId);
        if (!item.url) setQueue(current => current.map(queued => queued.id === item.id ? { ...queued, url } : queued));
        if (!gallery.some(image => image.url === url)) {
          const isFirst = gallery.length === 0 && completed === 0;
          await api('api/product-images/create', { method: 'POST', body: {
            productId, imageUrl: url, title: item.file.name.slice(0, 200), altText: '',
            displayOrder: isFirst ? 0 : nextOrder++, isMain: isFirst, imageType: isFirst ? 'Main' : 'Gallery',
          } });
        }
        completed++;
        setQueue(current => current.filter(queued => queued.id !== item.id));
      }
      show(`${completed.toLocaleString('fa-IR')} تصویر ثبت شد.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'ثبت تصویر ناموفق بود.';
      setNotice(`${completed.toLocaleString('fa-IR')} تصویر ثبت شد. فایل‌های باقی‌مانده برای تلاش دوباره حفظ شدند. ${message}`);
    } finally {
      await readImages().catch(() => undefined);
      operation.current = false;
      onBusy(false);
    }
  }

  function editText(image: GalleryImage, field: keyof ImageText, value: string) {
    setDrafts(current => {
      const next = { ...current };
      const draft = { ...image, ...current[image.id], [field]: value };
      if (draft.title === image.title && draft.altText === image.altText) delete next[image.id];
      else next[image.id] = { title: draft.title, altText: draft.altText };
      return next;
    });
  }

  function move(image: GalleryImage, neighbor: GalleryImage, direction: -1 | 1) {
    void change(() => api(`api/product-images/product/${productId}/order`, {
      method: 'PATCH', body: { imageId: image.id, neighborId: neighbor.id, direction },
    }), 'ترتیب تصاویر ذخیره شد.');
  }

  return <section className={styles.gallery} aria-label="گالری تصاویر قطعه" aria-busy={loading || busy}>
    <div className={styles.tools}>
      <label className={styles.pick}>
        <ImagePlus size={18} aria-hidden="true" /> انتخاب یک یا چند تصویر
        <input type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={busy}
          onChange={event => { choose(event.currentTarget.files); event.currentTarget.value = ''; }} />
      </label>
      <button type="button" className="ghost" onClick={readAgain} disabled={loading || busy} aria-label="بازخوانی تصاویر"><RefreshCw size={17} /></button>
    </div>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {queue.length > 0 && <div className={styles.queue}>
      <ul>{queue.map(item => <li key={item.id}><bdi>{item.file.name}</bdi><button type="button" className="ghost" disabled={busy}
        aria-label={`لغو ${item.file.name}`} onClick={() => setQueue(current => current.filter(file => file.id !== item.id))}>لغو</button></li>)}</ul>
      <button type="button" className="primary" disabled={busy || loading} onClick={() => void upload()}>{busy ? 'در حال ثبت…' : `افزودن ${queue.length.toLocaleString('fa-IR')} تصویر`}</button>
    </div>}
    {error && <p className={styles.notice} role="alert">{error}</p>}
    {loading && <p role="status">در حال دریافت تصاویر…</p>}
    {!loading && !error && !images.length && <p>هنوز تصویری برای این قطعه ثبت نشده است.</p>}
    <ul className={styles.images}>{images.map((image, index) => {
      const rank = remaining.findIndex(item => item.id === image.id);
      const upper = rank > 0 ? remaining[rank - 1] : undefined;
      const lower = rank >= 0 ? remaining[rank + 1] : undefined;
      const draft = drafts[image.id];
      const label = `تصویر ${(index + 1).toLocaleString('fa-IR')}`;
      return <li key={image.id} className={styles.image}>
        <AdminImage className={styles.thumb} src={image.src} alt={image.altText} fallbackLabel="تصویر بارگذاری نشد" />
        <label>متن جایگزین<input value={draft?.altText ?? image.altText} maxLength={500} disabled={busy} onChange={event => editText(image, 'altText', event.target.value)} /></label>
        <label>عنوان<input value={draft?.title ?? image.title} maxLength={200} disabled={busy} onChange={event => editText(image, 'title', event.target.value)} /></label>
        <div className={styles.actions}>
          {draft && <button type="button" className="ghost" disabled={busy || loading} onClick={() => void change(async () => {
            await api(`api/product-images/${image.id}/metadata`, { method: 'PATCH', body: draft });
            setDrafts(current => { const next = { ...current }; delete next[image.id]; return next; });
          }, 'مشخصات تصویر ذخیره شد.')}>ذخیره متن</button>}
          <button type="button" className="ghost" disabled={busy || loading || image.isMain} onClick={() => onSetMain(image.id)}>{image.isMain ? 'تصویر اصلی' : 'انتخاب به‌عنوان اصلی'}</button>
          <button type="button" className="ghost" disabled={busy || loading || !upper} aria-label={`بالاتر بردن ${label}`} onClick={() => upper && move(image, upper, -1)}><ArrowUp size={16} /></button>
          <button type="button" className="ghost" disabled={busy || loading || !lower} aria-label={`پایین‌تر بردن ${label}`} onClick={() => lower && move(image, lower, 1)}><ArrowDown size={16} /></button>
          <button type="button" className="ghost" disabled={busy || loading || Boolean(draft)} aria-label={`حذف ${label}`} onClick={() => onDelete(image.id)}><Trash2 size={16} /></button>
        </div>
      </li>;
    })}</ul>
  </section>;
}
