'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import styles from './ContactRequestsWorkspace.module.css';

type ContactRequest = Record<string, unknown>;
const read = (item: ContactRequest, key: string) => {
  const actual = Object.keys(item).find(name => name.toLocaleLowerCase() === key.toLocaleLowerCase());
  return actual ? item[actual] : undefined;
};
const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });

export function ContactRequestsWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ContactRequest[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const result = unwrapData(await api('api/admin/contact-requests', { query: { page } }));
      if (request !== requestId.current) return;
      setItems(Array.isArray(result?.items) ? result.items : []);
      setHasNextPage(Boolean(result?.hasNextPage));
    } catch (cause) {
      if (request !== requestId.current) return;
      setError(cause instanceof Error ? cause.message : 'دریافت درخواست‌های تماس ناموفق بود.');
    } finally { if (request === requestId.current) setLoading(false); }
  }, [page]);
  useEffect(() => {
    void load();
    return () => { requestId.current++; };
  }, [load]);

  const remove = async (id: string, name: string) => {
    if (!id || id === 'undefined' || deletingId) return;
    if (!(await confirm({ title: 'حذف درخواست تماس', message: `درخواست تماس ${name} برای همیشه حذف شود؟`, confirmLabel: 'حذف درخواست', danger: true }))) return;
    setDeletingId(id);
    try {
      await api(`api/admin/contact-requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const remaining = items.filter(item => String(read(item, 'contactRequestId')) !== id);
      if (!remaining.length && page > 1) setPage(current => Math.max(1, current - 1));
      else setItems(remaining);
      show('درخواست تماس حذف شد.');
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'حذف درخواست تماس ناموفق بود.', 'error');
    } finally { setDeletingId(null); }
  };

  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>درخواست‌های تماس</h1><p>پیام‌هایی که از فرم تماس فروشگاه ارسال شده‌اند؛ شمارهٔ تماس را برای برقراری تماس انتخاب کنید.</p></div><button type="button" className="ghost" onClick={() => void load()} disabled={loading}>به‌روزرسانی</button></div>
    <div className={`card ${styles.list}`}>
      {loading ? <div className="loading" role="status"><i/><span>در حال دریافت درخواست‌ها…</span></div> : error ? <div className="error-state" role="alert"><b>دریافت درخواست‌ها ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : items.length ? <div className={styles.items}>{items.map((item, index) => {
        const requestId = read(item, 'contactRequestId');
        const id = String(requestId ?? index);
        const name = String(read(item, 'fullName') ?? 'نام ثبت نشده');
        const phone = String(read(item, 'phone') ?? '');
        const createdAt = read(item, 'createdAt');
        let timestamp = 'زمان ثبت نامشخص';
        if (typeof createdAt === 'string' || typeof createdAt === 'number') {
          const parsed = new Date(createdAt);
          if (!Number.isNaN(parsed.getTime())) timestamp = date.format(parsed);
        }
        return <article className={styles.item} key={id}><header><div><h2>{name}</h2><time>{timestamp}</time></div><div className={styles.actions}>{phone ? <a href={`tel:${encodeURIComponent(phone)}`} dir="ltr">{phone}</a> : <span>شماره ثبت نشده</span>}<button type="button" className={styles.delete} disabled={!requestId || deletingId !== null} onClick={() => void remove(id, name)} aria-label={`حذف درخواست تماس ${name}`} title="حذف دائمی درخواست">{deletingId === id ? 'در حال حذف…' : <><Trash2 size={16}/>حذف</>}</button></div></header><h3>{String(read(item, 'subject') ?? 'بدون موضوع')}</h3><p>{String(read(item, 'message') ?? 'متنی ثبت نشده است.')}</p><small>شناسهٔ درخواست: <bdi>{id}</bdi></small></article>;
      })}</div> : <div className="empty">درخواستی ثبت نشده است.</div>}
    </div>
    {!loading && !error && <nav className="pagination" aria-label="صفحه‌بندی درخواست‌های تماس"><button type="button" disabled={page <= 1} onClick={() => setPage(current => Math.max(1, current - 1))}>قبلی</button><span>صفحهٔ {page.toLocaleString('fa-IR')}</span><button type="button" disabled={!hasNextPage} onClick={() => setPage(current => current + 1)}>بعدی</button></nav>}
  </>;
}
