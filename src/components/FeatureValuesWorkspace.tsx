'use client';

import { useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { ProductFeaturesEditor } from './ProductFeaturesEditor';
import { useToast } from './Toast';

type ProductHit = { productId: number; productName: string; productCode: string };

export function FeatureValuesWorkspace() {
  const { show } = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductHit[]>([]);
  const [selected, setSelected] = useState<ProductHit | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchRequest = useRef(0);
  const search = async () => {
    const keyword = query.trim();
    if (!keyword) return;
    const request = ++searchRequest.current;
    setLoading(true);
    setSearchError('');
    try {
      if (/^\d+$/.test(keyword)) {
        const [idLookup, codeLookup] = await Promise.allSettled([
          api(`api/Product/${keyword}`),
          api('api/Product/search', { query: { keyword, page: 1, pageSize: 50 } }),
        ]);
        const idProduct = idLookup.status === 'fulfilled'
          ? (idLookup.value?.data ?? idLookup.value?.Data ?? idLookup.value)
          : null;
        const matches = codeLookup.status === 'fulfilled'
          ? unwrapList(codeLookup.value)
          : [];
        const combined = [
          ...matches,
          ...(idProduct?.productId ? [idProduct] : []),
        ];
        const unique = [...new Map(combined
          .filter(product => product?.productId)
          .map(product => [Number(product.productId), product])).values()];
        if (unique.length) {
          if (request === searchRequest.current) {
            setResults(unique);
            setSelected(unique.length === 1 ? unique[0] : null);
            setHasSearched(true);
          }
          return;
        }
        if (codeLookup.status === 'rejected' && idLookup.status === 'fulfilled') throw codeLookup.reason;
        if (codeLookup.status === 'rejected' && idLookup.status === 'rejected') throw codeLookup.reason;
        if (idLookup.status === 'rejected' && (idLookup.reason as { status?: number })?.status !== 404) throw idLookup.reason;
        if (request === searchRequest.current) {
          setResults([]);
          setSelected(null);
          setHasSearched(true);
        }
        return;
      }
      const found = unwrapList(await api('api/Product/search', { query: { keyword, page: 1, pageSize: 20 } }));
      if (request === searchRequest.current) {
        setResults(found);
        setSelected(found.length === 1 ? found[0] : null);
        setHasSearched(true);
      }
    } catch (cause) {
      if (request === searchRequest.current) {
        setResults([]);
        setSelected(null);
        setHasSearched(true);
        const message = cause instanceof Error ? cause.message : 'جست‌وجوی محصول ناموفق بود.';
        setSearchError(message);
        show(message, 'error');
      }
    } finally { if (request === searchRequest.current) setLoading(false); }
  };

  return <div className="feature-workspace"><div className="page-head"><div><div className="eyebrow">کاتالوگ</div><h1>مقادیر ویژگی محصولات</h1><p>محصول را با نام، کد یا شناسه پیدا کنید و ویژگی‌های آن را ثبت یا ویرایش کنید.</p></div></div>
    <div className="card feature-search-card"><div className="searchbox"><Search size={17} /><input value={query} onChange={(event) => { searchRequest.current++; setLoading(false); setResults([]); setSelected(null); setHasSearched(false); setSearchError(''); setQuery(event.target.value); }} onKeyDown={(event) => { if (event.key === 'Enter') void search(); }} placeholder="نام، کد یا شناسه محصول" aria-label="جست‌وجوی محصول" /></div><button type="button" className="primary" onClick={() => void search()} disabled={loading || !query.trim()}>{loading ? 'در حال جست‌وجو...' : 'جست‌وجو'}</button></div>
    {searchError && <p className="error-state" role="alert">{searchError}</p>}
    {results.length > 0 && <div className="card feature-search-results">{results.map((product) => <button key={product.productId} type="button" className={selected?.productId === product.productId ? 'selected' : ''} onClick={() => setSelected(product)}><strong>{product.productName}</strong><span>{product.productCode} · #{product.productId}</span></button>)}</div>}
    {!selected && <div className="card feature-empty-state"><strong>{results.length ? 'یک محصول را انتخاب کنید' : hasSearched && !searchError ? 'محصولی پیدا نشد' : 'برای ثبت مقدار، اول محصول را پیدا کنید'}</strong><p>{hasSearched && !results.length && !searchError ? 'عبارت دیگری مثل کد محصول، نام قطعه یا شناسه را جست‌وجو کنید.' : 'نام، کد یا شناسه محصول را جست‌وجو کنید. بعد از انتخاب محصول، فقط ویژگی‌های متصل به دسته همان محصول نمایش داده می‌شود و می‌توانید مقدارشان را ثبت، ویرایش یا حذف کنید.'}</p></div>}
    {selected && <div className="card feature-selected"><h2>{selected.productName}</h2><p>کد محصول: {selected.productCode} · شناسه: {selected.productId}</p><ProductFeaturesEditor key={selected.productId} productId={selected.productId} /></div>}
  </div>;
}
// Test
