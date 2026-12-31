'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Flag, Phone, Search, Trash2, X } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import styles from './ContactRequestsWorkspace.module.css';

type ContactRequest = Record<string, unknown>;
type RequestStatus = 'all' | 'unread' | 'followed';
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
  const [totalCount, setTotalCount] = useState(0);
  const [allCount, setAllCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [followedCount, setFollowedCount] = useState(0);
  const [status, setStatus] = useState<RequestStatus>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ContactRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const result = unwrapData(await api('api/admin/contact-requests', { query: { page, query, status: status === 'all' ? '' : status === 'unread' ? 'Unread' : 'Followed' } }));
      if (request !== requestId.current) return;
      setItems(Array.isArray(result?.items) ? result.items : []);
      setHasNextPage(Boolean(result?.hasNextPage));
      setTotalCount(Number(result?.totalCount ?? 0));
      setAllCount(Number(result?.searchedCount ?? result?.totalCount ?? 0));
      setUnreadCount(Number(result?.unreadCount ?? 0));
      setFollowedCount(Number(result?.followedCount ?? 0));
    } catch (cause) {
      if (request !== requestId.current) return;
      setError(cause instanceof Error ? cause.message : 'دریافت درخواست‌های تماس ناموفق بود.');
    } finally { if (request === requestId.current) setLoading(false); }
  }, [page, query, status]);

  useEffect(() => { void load(); return () => { requestId.current++; }; }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => { setPage(1); setQuery(search.trim()); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!selected) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busyId) setSelected(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selected, busyId]);

  const selectedId = selected ? String(read(selected, 'contactRequestId') ?? '') : '';
  const selectedName = selected ? String(read(selected, 'fullName') ?? 'نام ثبت نشده') : '';
  const selectedPhone = selected ? String(read(selected, 'phone') ?? '') : '';
  const selectedFollowed = Boolean(selected && read(selected, 'isFollowed'));

  const formatDate = (value: unknown) => {
    if (typeof value !== 'string' && typeof value !== 'number') return 'زمان ثبت نامشخص';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? 'زمان ثبت نامشخص' : date.format(parsed);
  };

  const updateState = async (item: ContactRequest, update: { isRead?: boolean; isFollowed?: boolean }) => {
    const id = String(read(item, 'contactRequestId') ?? '');
    if (!id || busyId) return;
    setBusyId(id);
    try {
      await api(`api/admin/contact-requests/${encodeURIComponent(id)}/state`, { method: 'PATCH', body: update });
      const apply = (row: ContactRequest): ContactRequest => String(read(row, 'contactRequestId')) === id ? { ...row, ...update, ...(update.isRead !== undefined ? { IsRead: update.isRead } : {}), ...(update.isFollowed !== undefined ? { IsFollowed: update.isFollowed } : {}) } : row;
      setItems(current => current.map(apply));
      setSelected(current => current && String(read(current, 'contactRequestId')) === id ? apply(current) : current);
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'ذخیرهٔ وضعیت درخواست ناموفق بود.', 'error');
    } finally { setBusyId(null); }
  };

  const openDetails = async (item: ContactRequest) => {
    setSelected(item);
    if (!Boolean(read(item, 'isRead'))) await updateState(item, { isRead: true });
  };

  const remove = async (item: ContactRequest) => {
    const id = String(read(item, 'contactRequestId') ?? '');
    const name = String(read(item, 'fullName') ?? 'نام ثبت نشده');
    if (!id || busyId) return;
    if (!(await confirm({ title: 'حذف درخواست تماس', message: `درخواست تماس ${name} برای همیشه حذف شود؟`, confirmLabel: 'حذف درخواست', danger: true }))) return;
    setBusyId(id);
    try {
      await api(`api/admin/contact-requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (selectedId === id) setSelected(null);
      show('درخواست تماس حذف شد.');
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'حذف درخواست تماس ناموفق بود.', 'error');
    } finally { setBusyId(null); }
  };

  const tabs: Array<{ id: RequestStatus; label: string; count: number }> = [
    { id: 'all', label: 'همهٔ درخواست‌ها', count: allCount },
    { id: 'unread', label: 'خوانده‌نشده', count: unreadCount },
    { id: 'followed', label: 'پیگیری‌شده', count: followedCount },
  ];

  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>درخواست‌های تماس</h1><p>پیام‌های مشتریان را ببینید، وضعیت پیگیری را نگه دارید و با یک کلیک با آن‌ها تماس بگیرید.</p></div><button type="button" className="ghost" onClick={() => void load()} disabled={loading}>به‌روزرسانی</button></div>
    <nav className={styles.tabs} aria-label="وضعیت درخواست تماس">{tabs.map(tab => <button key={tab.id} type="button" className={status === tab.id ? styles.activeTab : ''} aria-current={status === tab.id ? 'page' : undefined} onClick={() => { setStatus(tab.id); setPage(1); }}><span>{tab.label}</span><b>{tab.count.toLocaleString('fa-IR')}</b></button>)}</nav>
    <section className={styles.toolbar}><label className={styles.search}><Search size={16}/><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="نام، تلفن یا متن پیام" aria-label="جست‌وجوی نام، تلفن یا متن پیام"/><kbd>/</kbd></label><span className={styles.resultCount}>{totalCount.toLocaleString('fa-IR')} درخواست</span></section>
    <section className={`card ${styles.list}`}>
      {loading ? <div className="loading" role="status"><i/><span>در حال دریافت درخواست‌ها…</span></div> : error ? <div className="error-state" role="alert"><b>دریافت درخواست‌ها ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : items.length ? <div className={styles.items}>{items.map((item, index) => {
        const id = String(read(item, 'contactRequestId') ?? index);
        const name = String(read(item, 'fullName') ?? 'نام ثبت نشده');
        const phone = String(read(item, 'phone') ?? '');
        const isRead = Boolean(read(item, 'isRead'));
        const isFollowed = Boolean(read(item, 'isFollowed'));
        return <article className={`${styles.item} ${!isRead ? styles.unreadItem : ''}`} key={id}>
          <div className={styles.requestIdentity}><span className={`${styles.avatar} ${!isRead ? styles.unreadAvatar : ''}`}>{name.trim().slice(0, 1) || 'م'}</span><div><h2>{name}</h2><span>{String(read(item, 'subject') ?? 'بدون موضوع')}</span><time>{formatDate(read(item, 'createdAt'))}</time></div></div>
          <p className={styles.message}>{String(read(item, 'message') ?? 'متنی ثبت نشده است.')}</p>
          <div className={styles.rowStatus}>{!isRead && <span className={styles.unreadBadge}>خوانده‌نشده</span>}{isFollowed && <span className={styles.followBadge}><Flag size={12}/>پیگیری‌شده</span>}</div>
          <div className={styles.actions}><button type="button" className={styles.view} onClick={() => void openDetails(item)}><Eye size={14}/>مشاهده</button><button type="button" className={isFollowed ? styles.followedButton : styles.follow} disabled={busyId === id} onClick={() => void updateState(item, { isFollowed: !isFollowed })}><Flag size={14}/>{isFollowed ? 'لغو پیگیری' : 'پیگیری'}</button>{phone && <a className={styles.call} href={`tel:${encodeURIComponent(phone)}`} dir="ltr"><Phone size={14}/><bdi>{phone}</bdi></a>}<button type="button" className={styles.delete} disabled={busyId === id} onClick={() => void remove(item)} aria-label={`حذف درخواست تماس ${name}`} title="حذف دائمی درخواست">{busyId === id ? '…' : <Trash2 size={14}/>}</button></div>
        </article>;
      })}</div> : <div className={styles.empty}>{query ? 'درخواستی با این عبارت پیدا نشد.' : status === 'unread' ? 'درخواست خوانده‌نشده‌ای وجود ندارد.' : status === 'followed' ? 'درخواستی برای پیگیری انتخاب نشده است.' : 'درخواستی ثبت نشده است.'}</div>}
    </section>
    {!loading && !error && <nav className={styles.pagination} aria-label="صفحه‌بندی درخواست‌های تماس"><button type="button" disabled={page <= 1} onClick={() => setPage(current => Math.max(1, current - 1))}>قبلی</button><span>صفحهٔ {page.toLocaleString('fa-IR')}</span><button type="button" disabled={!hasNextPage} onClick={() => setPage(current => current + 1)}>بعدی</button></nav>}
    {selected && <div className={styles.backdrop} role="presentation" onClick={event => { if (event.target === event.currentTarget && !busyId) setSelected(null); }}><section className={styles.detailDialog} role="dialog" aria-modal="true" aria-labelledby="contact-request-detail-title"><header><div><span className={styles.dialogEyebrow}>درخواست تماس</span><h2 id="contact-request-detail-title">جزئیات پیام مشتری</h2></div><button type="button" className={styles.close} aria-label="بستن جزئیات" onClick={() => setSelected(null)}><X size={18}/></button></header><div className={styles.detailBody}><div className={styles.detailTop}><span className={styles.detailAvatar}>{selectedName.trim().slice(0, 1) || 'م'}</span><div><h3>{selectedName}</h3><span>{formatDate(read(selected, 'createdAt'))}</span></div></div><dl><div><dt>موضوع</dt><dd>{String(read(selected, 'subject') ?? 'بدون موضوع')}</dd></div><div><dt>شمارهٔ تماس</dt><dd dir="ltr">{selectedPhone || 'شماره ثبت نشده'}</dd></div><div className={styles.messageDetail}><dt>متن پیام</dt><dd>{String(read(selected, 'message') ?? 'متنی ثبت نشده است.')}</dd></div></dl><div className={styles.detailStatus}>{!Boolean(read(selected, 'isRead')) && <span className={styles.unreadBadge}>خوانده‌نشده</span>}{selectedFollowed && <span className={styles.followBadge}><Flag size={12}/>پیگیری‌شده</span>}</div></div><footer><button type="button" className={styles.follow} disabled={busyId === selectedId} onClick={() => void updateState(selected, { isFollowed: !selectedFollowed })}><Flag size={15}/>{selectedFollowed ? 'لغو پیگیری' : 'پیگیری درخواست'}</button>{selectedPhone && <a className={styles.callPrimary} href={`tel:${encodeURIComponent(selectedPhone)}`} dir="ltr"><Phone size={15}/>تماس با مشتری</a>}<button type="button" className={styles.deleteDetail} disabled={busyId === selectedId} onClick={() => void remove(selected)}><Trash2 size={15}/>حذف</button></footer></section></div>}
  </>;
}
