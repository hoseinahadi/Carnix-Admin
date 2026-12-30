'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Rotate3D } from 'lucide-react';
import { API_BASE, api, unwrapList } from '@/lib/api';
import { fetchProductImages, toGalleryImages } from '@/lib/productImages';
import { AdminImage } from './AdminImage';
import { useAdminNavigationConfirmation, useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { CatalogDropdown } from './CatalogDropdown';
import { useConfirm } from './ConfirmProvider';
import { useToast } from './Toast';
import styles from './ProductPlaybackEditor.module.css';

const endpoints = {
  videos: { base: 'api/product-videos', key: 'productVideoId', url: 'videoUrl', name: 'ویدیو' },
  views360: { base: 'api/product-360-views', key: 'product360ViewId', url: 'viewUrl', name: 'منبع' },
} as const;
const displayTypes = [
  { value: 'Gallery', label: 'پخش با انتخاب کاربر' },
  { value: 'Main', label: 'ویدیوی اصلی' },
  { value: 'Tutorial', label: 'آموزش نصب یا استفاده' },
];
type Draft = {
  id: number; title: string; url: string; description: string; displayType: string; order: number; active: boolean;
};
const blank: Draft = { id: 0, title: '', url: '', description: '', displayType: 'Gallery', order: 0, active: true };

function publicUrl(value: string, base = API_BASE): string {
  const source = value.trim();
  if (!source) return '';
  try {
    const url = new URL(source, base);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function ProductPlaybackEditor({ productId, section, onBusy }: {
  productId: number;
  section: 'videos' | 'views360';
  onBusy: (bool: boolean) => void;
}) {
  const endpoint = endpoints[section];
  const video = section === 'videos';
  const { show } = useToast();
  const { confirm } = useConfirm();
  const confirmNavigation = useAdminNavigationConfirmation();
  const [records, setRecords] = useState<Draft[]>([]);
  const [draft, setDraft] = useState<Draft>(blank);
  const [initial, setInitial] = useState<Draft>(blank);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [poster, setPoster] = useState('');
  const [frames, setFrames] = useState<string[]>([]);
  const [angle, setAngle] = useState(0);
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewRequest = useRef<AbortController | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useAdminUnsavedChanges(`playback:${section}:${productId}`, dirty || busy, video ? 'ویدیوی محصول' : 'نمای ۳۶۰ درجه');

  const clearPreview = useCallback(() => {
    previewRequest.current?.abort();
    setPreviewUrl(''); setFrames([]); setAngle(0); setPreviewError(''); setPreviewLoading(false);
  }, []);
  const edit = useCallback((next: Draft) => {
    setInitial(next); setDraft(next); clearPreview();
  }, [clearPreview]);
  const read = useCallback(async (signal?: AbortSignal) => {
    const response = await api(`${endpoint.base}/get-by-product/${productId}`, { signal });
    return unwrapList(response).map(row => ({
      id: Number(row[endpoint.key]), title: String(row.title ?? ''), url: String(row[endpoint.url] ?? ''),
      description: String(row.description ?? ''), displayType: String(row.displayType || 'Gallery'),
      order: Number(row.displayOrder ?? 0), active: row.isActive !== false,
    })).filter(row => row.id > 0);
  }, [endpoint, productId]);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const next = await read(signal);
      if (!signal?.aborted) { setRecords(next); edit(next[0] ?? blank); }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'دریافت اطلاعات ناموفق بود.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [edit, read]);
  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    if (!video) void fetchProductImages(productId).then(images => {
      if (!request.signal.aborted) setPoster(toGalleryImages(images)[0]?.src ?? '');
    }).catch(() => {});
    return () => { request.abort(); previewRequest.current?.abort(); };
  }, [load, productId, video]);

  async function switchRecord(id: number) {
    if (busy || (dirty && !(await confirmNavigation()))) return;
    edit(records.find(item => item.id === id) ?? blank);
  }

  async function save() {
    if (busy) return;
    if (!draft.title.trim() || !publicUrl(draft.url)) {
      show('عنوان و نشانی معتبر رسانه را وارد کنید.', 'error');
      return;
    }
    setBusy(true); onBusy(true);
    try {
      const body = {
        [endpoint.key]: draft.id, productId, title: draft.title.trim(),
        [endpoint.url]: draft.url.trim(), description: draft.description.trim(),
        isActive: draft.active, displayOrder: draft.order,
        ...(video ? { displayType: draft.displayType } : {}),
      };
      await api(`${endpoint.base}/${draft.id ? `update/${draft.id}` : 'create'}`, { method: draft.id ? 'PUT' : 'POST', body });
      setInitial(draft);
      show(video ? 'ویدیو ذخیره شد.' : 'منبع ذخیره شد.');
      const previous = new Set(records.map(item => item.id));
      try {
        const next = await read();
        setRecords(next);
        edit(next.find(item => draft.id ? item.id === draft.id : !previous.has(item.id) && item.title === body.title && item.url === draft.url.trim()) ?? next[0] ?? blank);
      } catch {
        setError('ذخیره انجام شد. برای مشاهدهٔ نتیجه، فهرست را دوباره دریافت کنید.');
      }
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'ذخیره ناموفق بود.', 'error');
    } finally { setBusy(false); onBusy(false); }
  }
  async function remove() {
    if (!draft.id || busy) return;
    if (!(await confirm({ title: `حذف ${endpoint.name}`, message: `«${initial.title}» حذف شود؟`, confirmLabel: 'حذف', danger: true }))) return;
    setBusy(true); onBusy(true);
    try {
      await api(`${endpoint.base}/delete/${draft.id}`, { method: 'DELETE' });
      const remaining = records.filter(item => item.id !== draft.id);
      setRecords(remaining); edit(remaining[0] ?? blank);
      show('رسانه حذف شد.');
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'حذف ناموفق بود.', 'error');
    } finally { setBusy(false); onBusy(false); }
  }
  async function preview() {
    clearPreview();
    const url = publicUrl(draft.url);
    if (!url) { setPreviewError('نشانی معتبر رسانه را وارد کنید.'); return; }
    setPreviewUrl(url);
    if (video || !new URL(url).pathname.toLowerCase().endsWith('.json')) return;
    const request = new AbortController();
    previewRequest.current = request;
    setPreviewLoading(true);
    try {
      const response = await fetch(url, { credentials: 'omit', signal: request.signal });
      if (!response.ok) throw new Error('فهرست نماها در دسترس نیست.');
      const json = await response.json();
      const frameList = Array.isArray(json) ? json : json?.frames;
      const items = Array.isArray(frameList) ? frameList.slice(0, 360).map(frame => typeof frame === 'string' ? publicUrl(frame, response.url || url) : '').filter(Boolean) : [];
      if (items.length < 2) throw new Error('منبع باید دست‌کم دو نشانی تصویر در فهرست نماها داشته باشد.');
      if (!request.signal.aborted) setFrames(items);
    } catch (cause) {
      if (!request.signal.aborted) setPreviewError(cause instanceof Error ? cause.message : 'پیش‌نمایش منبع ناموفق بود.');
    } finally {
      if (!request.signal.aborted) setPreviewLoading(false);
    }
  }

  const frame = frames.length ? frames[Math.round(angle / 360 * frames.length) % frames.length] : undefined;
  const imageSource = previewUrl && /\.(jpe?g|png|webp|avif)$/i.test(new URL(previewUrl).pathname) ? previewUrl : '';
  const showExternal = previewUrl && (video ? Boolean(previewError) : !frame && !imageSource && !previewLoading);
  const inputs = <>
    <label>عنوان<input required value={draft.title} disabled={busy} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
    {video && <CatalogDropdown label="نوع نمایش" placeholder="انتخاب نوع نمایش" disabled={busy}
      value={draft.displayType} options={displayTypes} onChange={displayType => setDraft({ ...draft, displayType })} />}
    <label className={styles.wide}>{video ? 'نشانی ویدیو' : 'نشانی منبع'}
      <input required className={styles.source} inputMode="url" value={draft.url} disabled={busy}
        onChange={event => { setDraft({ ...draft, url: event.target.value }); clearPreview(); }} />
    </label>
  </>;

  return <section className={'card ' + styles.panel} aria-label={video ? 'تنظیم ویدیوی قطعه' : 'تنظیم نمای ۳۶۰ درجه'}>
    {loading ? <p role="status">در حال دریافت اطلاعات…</p> : error ? <div role="alert">
      <p className={styles.errors}>{error}</p><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button>
    </div> : <form className={styles.form} onSubmit={event => { event.preventDefault(); void save(); }}>
      {records.length > 0 && <div className={styles.row}>
        <CatalogDropdown label={video ? 'ویدیوهای ثبت‌شده' : 'منابع ثبت‌شده'} placeholder="انتخاب رکورد" value={String(draft.id)}
          disabled={busy} options={[{ value: '0', label: 'رکورد جدید' }, ...records.map(item => ({ value: String(item.id), label: item.title || endpoint.name }))]}
          onChange={id => void switchRecord(Number(id))} />
        <div><button type="button" className="ghost" disabled={busy || !draft.id} onClick={() => void switchRecord(0)}>افزودن {endpoint.name}</button>
          {draft.id > 0 && <button type="button" className="ghost" disabled={busy} onClick={() => void remove()}>حذف {endpoint.name}</button>}</div>
      </div>}
      {video ? <div className={styles.fields}>{inputs}</div> : <div className={styles.split}>
        <div className={styles.preview} aria-label="پیش‌نمایش ثابت">
          {frame || imageSource || poster ? <AdminImage src={frame || imageSource || poster} alt="پیش‌نمایش ثابت" /> : <><Rotate3D size={40} aria-hidden="true" /><span>پیش‌نمایش ثابت</span></>}
          {previewLoading && <span role="status">در حال دریافت نماها…</span>}
          {showExternal && <a href={previewUrl} target="_blank" rel="noopener noreferrer">بازکردن منبع نمایش</a>}
        </div>
        <div className={styles.form}>
          <div className={styles.fields}>{inputs}</div>
          <label className={styles.slider}>زاویه نمایش
            <input type="range" min="0" max="359" value={angle} disabled={frames.length < 2} onChange={event => setAngle(Number(event.target.value))} />
            <output>{angle.toLocaleString('fa-IR')}°</output>
          </label>
          <button className="ghost" type="button" disabled={!angle} onClick={() => setAngle(0)}><RotateCcw size={16} /> بازگشت به زاویه آغاز</button>
        </div>
      </div>}
      {video && <label>توضیحات<textarea rows={3} disabled={busy} value={draft.description}
        onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>}
      <details>
        <summary>تنظیمات بیشتر</summary>
        <div className={styles.fields}>
          <label>ترتیب نمایش<input type="number" min={0} max={2147483647} disabled={busy} value={draft.order}
            onChange={event => setDraft({ ...draft, order: Number(event.target.value) })} /></label>
          {!video && <label>توضیحات<textarea rows={2} disabled={busy} value={draft.description}
            onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>}
        </div>
      </details>
      {video && previewUrl && !previewError && <video className={styles.player} key={previewUrl} controls preload="metadata" src={previewUrl}
        onError={() => setPreviewError('پخش مستقیم از این نشانی در مرورگر امکان‌پذیر نیست.')} />}
      {previewError && <p role="alert" className={styles.errors}>{previewError} {video && showExternal &&
        <a href={previewUrl} target="_blank" rel="noopener noreferrer">بازکردن منبع ویدیو</a>}</p>}
      <label className={styles.switch}><input type="checkbox" checked={draft.active} disabled={busy} onChange={event => setDraft({ ...draft, active: event.target.checked })} />
        {video ? 'فعال' : 'نمایش چرخشی'}</label>
      <div className={styles.actions}>
        <button type="button" className="ghost" disabled={busy || previewLoading || !draft.url.trim()} onClick={() => void preview()}>
          {video ? <Play size={16} /> : <Rotate3D size={16} />}{video ? 'پیش‌نمایش ویدیو' : 'پیش‌نمایش منبع'}
        </button>
        <button type="submit" className="primary" disabled={busy}>{busy ? 'در حال ذخیره…' : video ? 'ذخیره ویدیو' : 'ذخیره منبع'}</button>
      </div>
    </form>}
  </section>;
}
