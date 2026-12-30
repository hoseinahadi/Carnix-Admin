'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, unwrapList } from '@/lib/api';
import { useAdminNavigationConfirmation, useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { CatalogDropdown } from './CatalogDropdown';
import { useConfirm } from './ConfirmProvider';
import { ProductScopeHeader } from './ProductScopeHeader';
import { ProductSelection, type ProductHit } from './ProductSelection';
import { useToast } from './Toast';
import formStyles from './ProductPlaybackEditor.module.css';
import tableStyles from './FeatureValuesWorkspace.module.css';

const base = 'api/admin/product-warranties';
const persianDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short', timeZone: 'UTC' });
type Warranty = {
  id: number; skuId: number | null; title: string; provider: string; months: number; date: string; active: boolean; terms: string;
};
type Sku = { id: number; skuCode: string; skuName?: string; isActive: boolean };
const empty: Warranty = { id: 0, skuId: null, title: '', provider: '', months: 0, date: '', active: true, terms: '' };

function SelectedWarranty({ product, changeProduct }: { product: ProductHit; changeProduct: () => void }) {
  const { productId } = product;
  const { show } = useToast();
  const { confirm } = useConfirm();
  const confirmNavigation = useAdminNavigationConfirmation();
  const [tab, setTab] = useState<'form' | 'skus'>('form');
  const [records, setRecords] = useState<Warranty[]>([]);
  const [skus, setSkus] = useState<Sku[]>([]);
  const [before, setBefore] = useState<Warranty>(empty);
  const [draft, setDraft] = useState<Warranty>(empty);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [skuError, setSkuError] = useState('');
  const mutated = useRef(false);
  const dirty = JSON.stringify(before) !== JSON.stringify(draft);
  useAdminUnsavedChanges(`warranty:${productId}`, dirty || busy, 'شرایط گارانتی');

  const edit = useCallback((row: Warranty) => { setBefore(row); setDraft(row); }, []);
  const read = useCallback(async (signal?: AbortSignal) =>
    unwrapList(await api(`${base}/get-by-product/${productId}`, { signal })).map(row => ({
      id: Number(row.productWarrantyId), skuId: row.productSKUID ?? row.productSkuid ?? row.productSkuId ?? null,
      title: String(row.title ?? ''), provider: String(row.providerName ?? ''), months: Number(row.warrantyPeriodMonths ?? 0),
      date: typeof row.startDate === 'string' ? row.startDate.slice(0, 10) : '',
      active: row.isActive !== false, terms: String(row.termsAndConditions ?? ''),
    })).filter(row => row.id > 0), [productId]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError(''); setSkuError('');
    const [warranties, variants] = await Promise.allSettled([
      read(signal),
      api(`api/admin/product-skus/manage-by-product/${productId}`, { signal }),
    ]);
    if (signal?.aborted) return;
    if (warranties.status === 'fulfilled') { setRecords(warranties.value); edit(warranties.value[0] ?? empty); }
    else setError(warranties.reason instanceof Error ? warranties.reason.message : 'دریافت گارانتی‌ها ناموفق بود.');
    if (variants.status === 'fulfilled') setSkus(unwrapList(variants.value));
    else setSkuError('تنوع‌های محصول دریافت نشدند.');
    setLoading(false);
  }, [edit, productId, read]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function pick(row: Warranty) {
    if (busy || (dirty && !(await confirmNavigation()))) return;
    edit(row); setTab('form');
  }
  async function save() {
    if (mutated.current) return;
    const title = draft.title.trim();
    if (!title || !Number.isSafeInteger(draft.months) || draft.months < 0 || draft.months > 2147483647) {
      show('عنوان و مدت معتبر گارانتی را وارد کنید.', 'error');
      return;
    }
    mutated.current = true; setBusy(true);
    try {
      await api(draft.id ? `${base}/manage-by-product/${productId}/${draft.id}` : `${base}/create`, {
        method: draft.id ? 'PUT' : 'POST',
        body: {
          productWarrantyId: draft.id, productId, productSKUID: draft.skuId,
          title, providerName: draft.provider.trim(), warrantyPeriodMonths: draft.months,
          startDate: draft.date ? `${draft.date}T00:00:00` : null,
          isActive: draft.active, termsAndConditions: draft.terms.trim(),
        },
      });
      setBefore(draft);
      show('گارانتی ذخیره شد.');
      try {
        const next = await read();
        setRecords(next);
        const previousIds = new Set(records.map(item => item.id));
        const saved = draft.id ? next.find(row => row.id === draft.id)
          : next.find(row => !previousIds.has(row.id) && row.title === title && row.skuId === draft.skuId);
        edit(saved ?? next[0] ?? empty);
      } catch { setError('گارانتی ذخیره شد. فهرست را دوباره دریافت کنید.'); }
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'ذخیرهٔ گارانتی ناموفق بود.', 'error');
    } finally { mutated.current = false; setBusy(false); }
  }
  async function remove() {
    if (!draft.id || mutated.current) return;
    mutated.current = true;
    try {
      if (!(await confirm({ title: 'حذف گارانتی', message: `«${before.title}» حذف شود؟`, confirmLabel: 'حذف گارانتی', danger: true }))) return;
      setBusy(true);
      await api(`${base}/delete/${draft.id}`, { method: 'DELETE' });
      const next = records.filter(row => row.id !== draft.id);
      setRecords(next); edit(next[0] ?? empty);
      show('گارانتی حذف شد.');
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'حذف گارانتی ناموفق بود.', 'error');
    } finally { mutated.current = false; setBusy(false); }
  }

  const scopeOptions = [{ value: '', label: 'همه تنوع‌ها' }, ...skus.map(sku => ({
    value: String(sku.id), label: [sku.skuCode, sku.skuName, sku.isActive ? '' : 'غیرفعال'].filter(Boolean).join(' · '),
  }))];
  if (draft.skuId && !scopeOptions.some(row => row.value === String(draft.skuId)))
    scopeOptions.push({ value: String(draft.skuId), label: `تنوع ${draft.skuId.toLocaleString('fa-IR')}` });
  const parsedDate = new Date(`${draft.date}T00:00:00Z`);
  const visibleDate = Number.isFinite(parsedDate.getTime()) ? persianDate.format(parsedDate) : '';
  return <>
    <ProductScopeHeader product={product} disabled={busy} onChange={() => {
      void confirmNavigation().then(ok => { if (ok) changeProduct(); });
    }} />
    <section className={'card ' + formStyles.panel} aria-label="گارانتی قطعه">
      <div className={tableStyles.tabs} role="group" aria-label="بخش‌های گارانتی">
        <button type="button" disabled={busy} aria-pressed={tab === 'form'} onClick={() => setTab('form')}>شرایط گارانتی</button>
        <button type="button" disabled={busy} aria-pressed={tab === 'skus'} onClick={() => setTab('skus')}>تنوع‌ها</button>
      </div>
      {loading ? <p role="status">در حال دریافت اطلاعات…</p> : error ? <div role="alert">
        <p className={formStyles.errors}>{error}</p><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button>
      </div> : tab === 'skus' ? <>
        {skuError ? <p role="alert" className={formStyles.errors}>{skuError}</p> : skus.length ? <table className={tableStyles.table} aria-label="گارانتی تنوع‌ها">
          <thead><tr><th>کد تنوع</th><th>نام تنوع</th><th>گارانتی‌های اختصاصی</th><th><span className={tableStyles.srOnly}>عملیات</span></th></tr></thead>
          <tbody>{skus.map(sku => {
            const matching = records.filter(row => row.skuId === sku.id);
            return <tr key={sku.id}><td><bdi>{sku.skuCode}</bdi></td><td>{sku.skuName || '—'}</td>
              <td>{matching.length.toLocaleString('fa-IR')}</td><td><button className="ghost" type="button"
                onClick={() => void pick(matching[0] ?? { ...empty, skuId: sku.id })}>{matching.length ? 'مشاهده گارانتی' : 'افزودن گارانتی'}</button></td></tr>;
          })}</tbody>
        </table> : <p>برای این قطعه تنوعی ثبت نشده است.</p>}
      </> : <form className={formStyles.form} onSubmit={event => { event.preventDefault(); void save(); }}>
        {records.length > 0 && <div className={formStyles.row}>
          <CatalogDropdown label="گارانتی‌های ثبت‌شده" placeholder="انتخاب گارانتی" value={String(draft.id)} disabled={busy}
            options={[{ value: '0', label: 'گارانتی جدید' }, ...records.map(row => ({ value: String(row.id), label: row.title }))]}
            onChange={id => void pick(records.find(row => row.id === Number(id)) ?? empty)} />
          <div><button type="button" className="ghost" disabled={busy || !draft.id} onClick={() => void pick(empty)}>افزودن گارانتی</button>
            {draft.id > 0 && <button type="button" className="ghost" disabled={busy} onClick={() => void remove()}>حذف گارانتی</button>}</div>
        </div>}
        <div className={formStyles.fields}>
          <label>عنوان ضمانت<input required value={draft.title} disabled={busy} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
          <CatalogDropdown label="دامنه پوشش" placeholder="همه تنوع‌ها" value={String(draft.skuId ?? '')} options={scopeOptions}
            disabled={busy || Boolean(skuError)} onChange={id => setDraft({ ...draft, skuId: id ? Number(id) : null })} />
          <label>شرکت ارائه‌دهنده<input value={draft.provider} disabled={busy} onChange={event => setDraft({ ...draft, provider: event.target.value })} /></label>
          <label>مدت (ماه)<input type="number" min="0" max="2147483647" step="1" value={draft.months} disabled={busy}
            onChange={event => setDraft({ ...draft, months: Number(event.target.value) })} /></label>
          <label>تاریخ شروع<input type="date" value={draft.date} disabled={busy} onChange={event => setDraft({ ...draft, date: event.target.value })} />
            {visibleDate && <small className={formStyles.fieldNote}>{visibleDate}</small>}</label>
          <label className={formStyles.switch}><input type="checkbox" checked={draft.active} disabled={busy}
            onChange={event => setDraft({ ...draft, active: event.target.checked })} />فعال</label>
        </div>
        {skuError && <p role="status" className={formStyles.errors}>{skuError}</p>}
        <label>شرایط<textarea rows={4} value={draft.terms} disabled={busy} onChange={event => setDraft({ ...draft, terms: event.target.value })} /></label>
        <div className={formStyles.actions}><button type="submit" className="primary" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیره گارانتی'}</button></div>
      </form>}
    </section>
  </>;
}

export function ProductWarrantyWorkspace() {
  const router = useRouter();
  const requested = Number(useSearchParams().get('productId'));
  return <ProductSelection title="گارانتی" initialProductId={Number.isSafeInteger(requested) && requested > 0 ? requested : undefined}
    onClear={() => router.replace('/admin/warranties')}>
    {(product, clear) => <SelectedWarranty key={product.productId} product={product} changeProduct={clear} />}
  </ProductSelection>;
}
