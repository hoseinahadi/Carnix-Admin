'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, unwrapData, unwrapList } from '@/lib/api';
import { CatalogDropdown } from './CatalogDropdown';
import { ProductReferenceField } from './ProductReferenceField';
import styles from './DiscountEditor.module.css';

export type BundleLine = { productId: number; productSkuId: number | null; quantity: number; productName?: string };
type Sku = { productSkuId: number; skuName: string; code: string };
type Quote = { price: number | null; items: (BundleLine & { unitPrice: number | null; discountAmount: number | null })[] };
const equivalent = (a: BundleLine, b: BundleLine) => a.productId === b.productId && a.productSkuId === b.productSkuId;
const money = (value: number) => value.toLocaleString('fa-IR') + ' ریال';

export function BundleDraftItems({ items, onChange }: { items: BundleLine[]; onChange: (items: BundleLine[]) => void }) {
  const [productId, setProductId] = useState<number | null>(null);
  const [sku, setSku] = useState('');
  const [variantResult, setVariantResult] = useState<{ productId: number; items: Sku[] }>();
  const [skuError, setSkuError] = useState('');
  const [skuRetry, setSkuRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; quote?: Quote; error?: string }>();
  const [retry, setRetry] = useState(0);
  const quoteKey = JSON.stringify(items.map(({ productId, productSkuId, quantity }) => ({ productId, productSkuId, quantity })));

  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();
    void api(`api/admin/product-skus/get-by-product/${productId}`, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted) {
        setVariantResult({ productId, items: unwrapList(response).map(row => ({
          ...row, productSkuId: Number(row.productSKUId ?? row.productSkuId ?? row.id),
        })) });
      }
    }).catch(() => { if (!controller.signal.aborted) setSkuError('تنوع‌های قطعه دریافت نشد.'); });
    return () => controller.abort();
  }, [productId, skuRetry]);

  useEffect(() => {
    if (quoteKey === '[]') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api('api/product-bundles/manage/quote', { method: 'POST', body: JSON.parse(quoteKey), signal: controller.signal })
        .then(response => {
          if (!controller.signal.aborted) setResult({ key: quoteKey, quote: unwrapData(response) });
        })
        .catch(cause => {
          if (!controller.signal.aborted) setResult({ key: quoteKey, error: cause instanceof Error ? cause.message : 'محاسبهٔ قیمت ناموفق بود.' });
        });
    }, 230);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [quoteKey, retry]);

  const variants = variantResult?.productId === productId ? variantResult.items : [];
  const candidate = productId ? { productId, productSkuId: sku ? Number(sku) : null, quantity: 1 } : null;
  const duplicate = candidate && items.some(item => equivalent(item, candidate));
  const current = result?.key === quoteKey ? result : undefined;

  return <section className={styles.products} aria-label="اقلام بسته">
    <div className={styles.productHeader}><h3>قطعات بسته</h3></div>
    <ProductReferenceField value={productId} label="افزودن قطعه" searchLabel="جست‌وجوی قطعه برای بسته"
      onChange={id => { setProductId(id); setSku(''); setSkuError(''); setVariantResult(undefined); }} />
    {variants.length > 0 && <CatalogDropdown label="تنوع قطعه" placeholder="محصول ساده" value={sku}
      options={[{ value: '', label: 'محصول ساده' }, ...variants.map(row => ({ value: String(row.productSkuId), label: row.skuName || row.code }))]}
      onChange={setSku} />}
    {skuError && <p role="alert">{skuError} <button type="button" className="ghost" onClick={() => { setSkuError(''); setSkuRetry(value => value + 1); }}>تلاش مجدد</button></p>}
    {candidate && <button type="button" className="ghost" disabled={Boolean(duplicate) || variantResult?.productId !== productId}
      onClick={() => { onChange([...items, candidate]); setProductId(null); setSku(''); setVariantResult(undefined); }}>
      <Plus size={16} /> {duplicate ? 'این قطعه در بسته هست' : 'افزودن به بسته'}
    </button>}
    <ul className={styles.productList}>
      {items.map((item, index) => {
        const quote = current?.quote?.items.find(line => equivalent(line, item));
        const title = quote?.productName || item.productName || `قطعه ${item.productId.toLocaleString('fa-IR')}`;
        return <li key={`${item.productId}:${item.productSkuId}:${index}`}>
          <label className={styles.quantity}><small>تعداد</small><input aria-label={`تعداد ${title}`} type="number" min="1" max="2147483647" step="1"
            value={item.quantity} onChange={event => {
              const quantity = Number(event.target.value);
              if (Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 2147483647)
                onChange(items.map((line, position) => position === index ? { ...line, quantity } : line));
            }} /></label>
          <div><b>{title}</b>{item.productSkuId && <small>شناسه تنوع {item.productSkuId.toLocaleString('fa-IR')}</small>}
            {quote?.unitPrice != null && <small>{money(quote.unitPrice * item.quantity - (quote.discountAmount ?? 0))}</small>}</div>
          <button type="button" className="ghost" aria-label={`حذف ${title} از بسته`} onClick={() => onChange(items.filter((_, row) => row !== index))}><Trash2 size={16} /></button>
        </li>;
      })}
    </ul>
    {items.length > 0 && <div className={styles.productHeader} aria-live="polite">
      <b>مجموع قیمت روز</b>
      {current?.error ? <span role="alert">{current.error} <button type="button" className="ghost" onClick={() => { setResult(undefined); setRetry(value => value + 1); }}>تلاش مجدد</button></span>
        : <span>{!current ? 'در حال محاسبه…' : current.quote?.price == null ? 'قیمت روز در دسترس نیست' : money(current.quote.price)}</span>}
    </div>}
  </section>;
}
