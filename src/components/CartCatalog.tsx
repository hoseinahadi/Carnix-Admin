'use client';

import { useEffect, useState } from 'react';
import { ArrowDownUp, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, unwrapData, unwrapList } from '@/lib/api';
import styles from './OrdersCatalog.module.css';

const views = [['', 'همه سبدها'], ['open', 'باز'], ['abandoned', 'رهاشده']] as const;
type View = typeof views[number][0];
type CartRow = { id: number; userId: number | null; status: string; itemCount: number; total: number; isHistory: boolean };
const labels: Record<string, string> = {
  active: 'باز', open: 'باز', abandoned: 'رهاشده', pending: 'در انتظار', archived: 'بایگانی‌شده',
  merged: 'ادغام‌شده', converted: 'تبدیل‌شده به سفارش', recovered: 'بازیابی‌شده',
};
const pageSize = 20;
const number = (value: number) => value.toLocaleString('fa-IR', { useGrouping: false });

export function CartCatalog() {
  const [view, setView] = useState<View>('');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [hasItems, setHasItems] = useState<'all' | 'yes' | 'no'>('all');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [searchId, setSearchId] = useState<number>();
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<CartRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setLoading(true); setLoadError('');
    const [sortField, sortDirection] = sortBy.split('-');
    void api('api/admin/operations/carts', { signal: request.signal, query: {
      page, pageSize, status: view, searchId, sortBy: sortField, sortDirection,
      hasItems: hasItems === 'all' ? undefined : hasItems === 'yes',
    } })
      .then(response => {
        if (request.signal.aborted) return;
        setRows(unwrapList(response));
        setTotal(Number(unwrapData(response)?.totalCount ?? 0));
      })
      .catch(cause => {
        if (!request.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'دریافت سبدها ناموفق بود.');
      }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [page, revision, searchId, view, sortBy, hasItems]);

  function apply() {
    const term = search.trim().replace(/^#/, '').replace(/[۰-۹٠-٩]/g, digit =>
      String(digit.charCodeAt(0) - (digit >= '۰' ? '۰' : '٠').charCodeAt(0)));
    const id = Number(term);
    if (term && (!/^\d+$/.test(term) || id < 1 || id > 2147483647)) {
      setSearchError('شناسهٔ کاربر یا سبد باید یک عدد معتبر باشد.');
      return;
    }
    setSearchError(''); setPage(1); setSearchId(term ? id : undefined);
    setRevision(value => value + 1);
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <section className={'card ' + styles.surface} aria-label="مدیریت سبدهای خرید">
    <h1 className={styles.srOnly}>سبدهای خرید</h1>
    <div className={styles.views} role="group" aria-label="وضعیت سبد خرید">
      {views.map(([value, title]) => <button key={value} type="button" aria-pressed={value === view}
        onClick={() => { setView(value); setPage(1); }}>{title}</button>)}
    </div>
    <form className={styles.search} onSubmit={event => { event.preventDefault(); apply(); }}>
      <label><Search size={17} aria-hidden="true" /><input type="search" inputMode="numeric" value={search}
        onChange={event => { setSearch(event.target.value); setSearchError(''); }} placeholder="شناسه کاربر یا سبد" aria-label="شناسه کاربر یا سبد" /></label>
      <button type="submit" className="ghost">جست‌وجو</button>
      {(search !== '' || searchId !== undefined) && <button type="button" className="ghost" onClick={() => {
        setSearch(''); setSearchId(undefined); setSearchError(''); setPage(1);
      }}>پاک‌کردن</button>}
      {searchError && <span role="alert">{searchError}</span>}
    </form>
    <div className={styles.cartControls}>
      <button type="button" className="ghost" aria-expanded={controlsOpen} aria-controls="cart-list-controls"
        aria-label="مرتب‌سازی سبدها" title="مرتب‌سازی" onClick={() => setControlsOpen(value => !value)}><ArrowDownUp size={16}/></button>
      <button type="button" className="ghost" aria-expanded={controlsOpen} aria-controls="cart-list-controls"
        aria-label="فیلتر سبدها" title="فیلتر" onClick={() => setControlsOpen(value => !value)}><SlidersHorizontal size={16}/></button>
      {(sortBy !== 'date-desc' || hasItems !== 'all') && <button type="button" className="ghost" onClick={() => { setSortBy('date-desc'); setHasItems('all'); setPage(1); }}><X size={14}/>پاک‌کردن مرتب‌سازی و فیلتر</button>}
    </div>
    {controlsOpen && <div id="cart-list-controls" className={styles.cartControlPanel}>
      <label>مرتب‌سازی
        <select value={sortBy} onChange={event => { setSortBy(event.target.value as typeof sortBy); setPage(1); }}>
          <option value="date-desc">آخرین تغییر؛ جدیدترین اول</option><option value="date-asc">آخرین تغییر؛ قدیمی‌ترین اول</option>
          <option value="amount-desc">مبلغ؛ بیشترین اول</option><option value="amount-asc">مبلغ؛ کمترین اول</option>
        </select>
      </label>
      <label>تعداد اقلام
        <select value={hasItems} onChange={event => { setHasItems(event.target.value as typeof hasItems); setPage(1); }}>
          <option value="all">همهٔ سبدها</option><option value="yes">دارای قلم</option><option value="no">بدون قلم</option>
        </select>
      </label>
    </div>}
    {loading ? <div className="loading" role="status"><i /><span>در حال دریافت سبدها…</span></div>
      : loadError ? <div role="alert" className="error-state"><span>{loadError}</span><button type="button" className="ghost"
        onClick={() => setRevision(value => value + 1)}>تلاش مجدد</button></div>
      : !rows.length ? <div className="empty">سبدی برای این فیلتر پیدا نشد.</div>
      : <>
        <table className={styles.table} aria-label="سبدهای خرید">
          <thead><tr><th scope="col">شماره سبد</th><th scope="col">کاربر</th><th scope="col">تعداد اقلام</th><th scope="col">جمع (ریال)</th><th scope="col">وضعیت</th></tr></thead>
          <tbody>{rows.map(row => <tr key={`${row.isHistory}:${row.id}`}>
            <td><small className={styles.compactLabel}>{row.isHistory ? 'شناسه سابقه' : 'شماره سبد'}</small>
              <b>{number(row.id)}</b>{row.isHistory && <small className="customer-phone">سابقه</small>}</td>
            <td><small className={styles.compactLabel}>کاربر</small>{row.userId ? `کاربر ${number(row.userId)}` : 'مهمان'}</td>
            <td><small className={styles.compactLabel}>تعداد اقلام</small>{row.itemCount.toLocaleString('fa-IR')}</td>
            <td><small className={styles.compactLabel}>جمع (ریال)</small>{row.total.toLocaleString('fa-IR')}</td>
            <td><small className={styles.compactLabel}>وضعیت</small><span className="badge info">{labels[row.status?.toLowerCase()] ?? (row.status || 'ثبت نشده')}</span></td>
          </tr>)}</tbody>
        </table>
        <div className={styles.footer} aria-live="polite">{total.toLocaleString('fa-IR')} سبد</div>
        {pages > 1 && <nav className={styles.pagination} aria-label="صفحه‌بندی سبدها">
          <button type="button" className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</button>
          <span>{number(page)} از {number(pages)}</span>
          <button type="button" className="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</button>
        </nav>}
      </>}
  </section>;
}
