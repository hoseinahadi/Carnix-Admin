'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api, unwrapData, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminNavigationConfirmation, useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { CatalogDropdown } from './CatalogDropdown';
import tabs from './FeatureValuesWorkspace.module.css';
import styles from './SupportTicketsManager.module.css';

const filters = [['open', 'تیکت‌های باز'], ['answered', 'پاسخ‌داده‌شده'], ['closed', 'بسته']] as const;
type Status = Exclude<typeof filters[number][0], ''>;
type Summary = {
  customerTicketId: number; userId: number; subject: string; status: Status; createdAt: string; updatedAt?: string;
};
type Ticket = Summary & {
  customerFirstName?: string; customerLastName?: string; relatedOrderId?: number; message: string;
  replies: { customerTicketReplyId: number; body: string; isFromSupport: boolean; createdAt: string }[];
};
const statusLabel: Record<Status, string> = { open: 'باز', answered: 'پاسخ‌داده‌شده', closed: 'بسته' };
const ticketApi = 'api/admin/operations/tickets';
const date = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
};

export function SupportTicketsManager() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const confirmNavigation = useAdminNavigationConfirmation();
  const [filter, setFilter] = useState<typeof filters[number][0]>('open');
  const [rows, setRows] = useState<Summary[]>([]);
  const [id, setId] = useState(0);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [reloadList, setReloadList] = useState(0);
  const [reloadDetail, setReloadDetail] = useState(0);
  const mutation = useRef(false);
  const pageSize = 20;
  useAdminUnsavedChanges('ticket-response', reply.trim().length > 0 || busy, 'پاسخ تیکت');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError('');
    void api(ticketApi, { query: { page, pageSize, status: filter, search: applied }, signal: controller.signal })
      .then(response => {
        if (controller.signal.aborted) return;
        const next: Summary[] = unwrapList(response);
        setRows(next);
        setTotal(Number(unwrapData(response)?.totalCount ?? 0));
        setId(current => current || next[0]?.customerTicketId || 0);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setListError(cause instanceof Error ? cause.message : 'دریافت فهرست ناموفق بود.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filter, page, applied, reloadList]);

  const readTicket = useCallback(async (ticketId: number, signal?: AbortSignal) =>
    unwrapData(await api(`${ticketApi}/${ticketId}`, { signal })) as Ticket, []);

  useEffect(() => {
    if (!id) { setTicket(null); setDetailError(''); setOpening(false); return; }
    const controller = new AbortController();
    setOpening(true); setDetailError('');
    void readTicket(id, controller.signal)
      .then(result => { if (!controller.signal.aborted) setTicket(result); })
      .catch(cause => {
        if (!controller.signal.aborted) setDetailError(cause instanceof Error ? cause.message : 'دریافت گفت‌وگو ناموفق بود.');
      }).finally(() => { if (!controller.signal.aborted) setOpening(false); });
    return () => controller.abort();
  }, [id, readTicket, reloadDetail]);

  async function changeSelection(change: () => void) {
    if (busy || (reply.trim() && !(await confirmNavigation()))) return;
    setReply(''); setReplying(false); setTicket(null); setDetailError('');
    change();
  }

  async function mutate(action: 'reply' | 'close' | 'open') {
    if (!ticket || mutation.current || (action === 'reply' && (!reply.trim() || ticket.status === 'closed'))) return;
    const active = ticket;
    mutation.current = true;
    try {
      if (action === 'close' && !(await confirm({
        title: 'پایان گفتگو', message: reply.trim() ? 'پاسخ ارسال‌نشده با بستن تیکت پاک می‌شود.' : 'این گفتگو بسته شود؟',
        confirmLabel: 'بستن تیکت', danger: true,
      }))) return;
      setBusy(true);
      const status = action === 'close' ? 'closed' : 'open';
      await api(`${ticketApi}/${active.customerTicketId}/${action === 'reply' ? 'replies' : 'status'}`, action === 'reply'
        ? { method: 'POST', body: { body: reply.trim() } }
        : { method: 'PATCH', body: { status } });
      if (action !== 'open') { setReply(''); setReplying(false); }
      setTicket(current => current ? { ...current, status: action === 'reply' ? 'answered' : status } : null);
      setReloadDetail(value => value + 1);
      setReloadList(value => value + 1);
      show(action === 'reply' ? 'پاسخ ارسال شد.' : action === 'close' ? 'گفتگو بسته شد.' : 'گفتگو دوباره باز شد.');
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'عملیات تیکت انجام نشد.', 'error');
    } finally { mutation.current = false; setBusy(false); }
  }

  const choices = [...rows];
  if (ticket && !choices.some(item => item.customerTicketId === ticket.customerTicketId)) choices.unshift(ticket);
  const customer = ticket && ([ticket.customerFirstName, ticket.customerLastName].filter(Boolean).join(' ')
    || `کاربر ${ticket.userId.toLocaleString('fa-IR')}`);
  return <section className={'card ' + styles.panel} aria-label="تیکت‌های پشتیبانی">
    <div className={tabs.tabs} role="group" aria-label="وضعیت تیکت‌ها">
      {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} disabled={busy}
        onClick={() => { if (value !== filter) void changeSelection(() => { setFilter(value); setPage(1); setId(0); }); }}>{label}</button>)}
    </div>
    <details className={styles.tools}>
      <summary>جست‌وجو و انتخاب تیکت</summary>
      <div className={styles.ticketPicker}>
        <CatalogDropdown label="تیکت انتخابی" searchable value={String(id || '')} disabled={busy || loading || !choices.length}
          placeholder={loading ? 'در حال دریافت تیکت‌ها…' : 'انتخاب تیکت'}
          options={choices.map(item => ({ value: String(item.customerTicketId), label: item.subject }))}
          onChange={value => { if (Number(value) !== id) void changeSelection(() => setId(Number(value))); }} />
        <button type="button" className="ghost" disabled={busy || loading} onClick={() => setReloadList(value => value + 1)}>به‌روزرسانی فهرست</button>
      </div>
      <form className={styles.search} onSubmit={event => {
        event.preventDefault();
        const term = search.trim();
        if (term === applied && page === 1) setReloadList(value => value + 1);
        else void changeSelection(() => { setApplied(term); setPage(1); setId(0); });
      }}>
        <input type="search" aria-label="موضوع یا شناسه تیکت" placeholder="موضوع، متن یا شناسه" value={search} onChange={event => setSearch(event.target.value)} />
        <button type="submit" className="ghost" disabled={busy}>جست‌وجو</button>
      </form>
      {total > pageSize && <nav className={styles.toolbar} aria-label="صفحه‌بندی تیکت‌ها">
        <button type="button" className="ghost" disabled={page <= 1 || loading || busy} onClick={() => void changeSelection(() => { setPage(page - 1); setId(0); })}>قبلی</button>
        <span>{page.toLocaleString('fa-IR')} از {Math.ceil(total / pageSize).toLocaleString('fa-IR')}</span>
        <button type="button" className="ghost" disabled={page * pageSize >= total || loading || busy} onClick={() => void changeSelection(() => { setPage(page + 1); setId(0); })}>بعدی</button>
      </nav>}
    </details>
    {listError && <p role="alert" className={styles.error}>{listError}</p>}
    {opening ? <p role="status">در حال دریافت گفت‌وگو…</p> : detailError ? <div role="alert" className={styles.error}>
      <p>{detailError}</p><button type="button" className="ghost" onClick={() => setReloadDetail(value => value + 1)}>تلاش مجدد</button>
    </div> : ticket ? <section aria-label="گفت‌وگوی تیکت">
      <header className={styles.head}><h2>{ticket.relatedOrderId ? `پیگیری ارسال سفارش ${ticket.relatedOrderId.toLocaleString('fa-IR')}` : ticket.subject}</h2>{!!ticket.relatedOrderId &&
        <Link className="ghost" href={`/admin/orders?orderId=${ticket.relatedOrderId}`}>مشاهده سفارش</Link>}</header>
      <div className={styles.meta}><b>{customer}</b><time dateTime={ticket.createdAt}>{date(ticket.createdAt)}</time>
        <span className="badge info">{statusLabel[ticket.status] ?? ticket.status}</span></div>
      <ol className={styles.conversation}>
        <li className={styles.message}><header><b>پیام مشتری</b></header><p>{ticket.message}</p></li>
        {(ticket.replies ?? []).map(item => <li className={styles.message} data-support={item.isFromSupport} key={item.customerTicketReplyId}>
          <header><b>{item.isFromSupport ? 'پاسخ پشتیبانی' : 'پیام مشتری'}</b><time dateTime={item.createdAt}>{date(item.createdAt)}</time></header>
          <p>{item.body}</p>
        </li>)}
      </ol>
      {ticket.status === 'closed' ? <div className={styles.actions}>
        <button type="button" className="ghost" disabled={busy} onClick={() => void mutate('open')}>بازگشایی گفتگو</button>
      </div> : replying ? <form className={styles.compose} onSubmit={event => { event.preventDefault(); void mutate('reply'); }}>
        <label>پاسخ پشتیبانی<textarea rows={4} maxLength={5000} value={reply} disabled={busy}
          onChange={event => setReply(event.target.value)} placeholder="پاسخ را بنویسید…" /></label>
        {reply.length > 0 && <small className={styles.count}>{reply.length.toLocaleString('fa-IR')} از ۵۰۰۰ نویسه</small>}
        <div className={styles.actions}>
          <button type="button" className="ghost" disabled={busy} onClick={() => void mutate('close')}>پایان گفتگو</button>
          <button type="submit" className="primary" disabled={busy || !reply.trim()}><Send size={16} />ارسال پاسخ</button>
        </div>
      </form> : <div className={styles.actions}>
        <button type="button" className="primary" disabled={busy} onClick={() => setReplying(true)}><Send size={16} />ارسال پاسخ</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => void mutate('close')}>پایان گفتگو</button>
      </div>}
    </section> : !loading && !listError && <p>تیکتی در این فهرست وجود ندارد.</p>}
  </section>;
}
