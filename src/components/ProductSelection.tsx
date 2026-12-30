'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { api, unwrapData, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import styles from './FeatureValuesWorkspace.module.css';

export type ProductHit = { productId: number; productName: string; productCode: string };

export function ProductSelection({ title, initialProductId, onClear, children }: {
  title: string;
  initialProductId?: number;
  onClear?: () => void;
  children: (product: ProductHit, clearProduct: () => void) => ReactNode;
}) {
  const { show } = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductHit[]>([]);
  const [selected, setSelected] = useState<ProductHit | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchRequest = useRef(0);
  useEffect(() => {
    if (!initialProductId) return;
    const controller = new AbortController();
    const request = ++searchRequest.current;
    setLoading(true);
    void api(`api/Product/${initialProductId}`, { signal: controller.signal }).then(response => {
      if (controller.signal.aborted || request !== searchRequest.current) return;
      const data = unwrapData(response);
      const record = data?.mainResults ?? data;
      if (!record?.productId) throw new Error('قطعه پیدا نشد.');
      setSelected(record);
    }).catch(cause => {
      if (!controller.signal.aborted && request === searchRequest.current)
        setSearchError(cause instanceof Error ? cause.message : 'دریافت قطعه ناموفق بود.');
    }).finally(() => {
      if (!controller.signal.aborted && request === searchRequest.current) setLoading(false);
    });
    return () => controller.abort();
  }, [initialProductId]);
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

  return <div className="feature-workspace">
    <h1 className={styles.srOnly}>{title}</h1>
    {selected ? children(selected, () => { ++searchRequest.current; setSelected(null); setResults([]); setQuery(''); setHasSearched(false); onClear?.(); }) : <>
    <div className="card feature-search-card"><div className="searchbox"><Search size={17} /><input value={query} onChange={(event) => { searchRequest.current++; setLoading(false); setResults([]); setSelected(null); setHasSearched(false); setSearchError(''); setQuery(event.target.value); }} onKeyDown={(event) => { if (event.key === 'Enter') void search(); }} placeholder="نام، کد یا شناسه محصول" aria-label="جست‌وجوی محصول" /></div><button type="button" className="primary" onClick={() => void search()} disabled={loading || !query.trim()}>{loading ? 'در حال جست‌وجو...' : 'جست‌وجو'}</button></div>
    {searchError && <p className="error-state" role="alert">{searchError}</p>}
    {results.length > 0 && <div className="card feature-search-results">{results.map((product) => <button key={product.productId} type="button" onClick={() => setSelected(product)}><strong>{product.productName}</strong><span>{product.productCode} · #{product.productId}</span></button>)}</div>}
    <div className="card feature-empty-state"><strong>{results.length ? 'یک محصول را انتخاب کنید' : hasSearched && !searchError ? 'محصولی پیدا نشد' : 'اول محصول را پیدا کنید'}</strong><p>{hasSearched && !results.length && !searchError ? 'عبارت دیگری مثل کد محصول، نام قطعه یا شناسه را جست‌وجو کنید.' : 'نام، کد یا شناسه محصول را جست‌وجو کنید.'}</p></div>
    </>}
  </div>;
}
