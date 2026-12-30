'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, RefreshCw, Send, X } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useDialogFocus } from '@/hooks/useDialogFocus';

const get = (source: any, key: string) => {
  if (!source || typeof source !== 'object') return undefined;
  if (source[key] !== undefined) return source[key];
  const match = Object.keys(source).find(item => item.toLowerCase() === key.toLowerCase());
  return match ? source[match] : undefined;
};
const date = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
};
const statusLabel = (value: unknown) => String(value ?? '').toLocaleLowerCase() === 'answered' ? 'پاسخ داده‌شده' : String(value ?? '').toLocaleLowerCase() === 'closed' ? 'بسته' : 'باز';

export function SupportTicketsManager() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [status, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 20;
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    setLoadError('');
    try {
      const result = unwrapData(await api('api/admin/operations/tickets', { query: { page, pageSize, status, search: appliedSearch } }));
      if (request !== listRequest.current) return;
      const items = get(result, 'items');
      setTickets(Array.isArray(items) ? items : []);
      setTotalCount(Number(get(result, 'totalCount') || 0));
    } catch (cause) {
      if (request === listRequest.current) setLoadError(cause instanceof Error ? cause.message : 'دریافت تیکت‌ها انجام نشد.');
    } finally { if (request === listRequest.current) setLoading(false); }
  }, [appliedSearch, page, show, status]);
  useEffect(() => { void load(); return () => { listRequest.current++; }; }, [load]);
  const applyFilters = () => {
    const nextSearch = search.trim();
    if (page === 1 && nextSearch === appliedSearch) void load();
    else {
      setPage(1);
      setAppliedSearch(nextSearch);
    }
  };

  const open = async (id: number, clearDraft = true) => {
    const request = ++detailRequest.current;
    setOpeningId(id);
    try {
      const result = unwrapData(await api(`api/admin/operations/tickets/${id}`));
      if (request !== detailRequest.current) return false;
      setSelected(result);
      if (clearDraft) setReply('');
      return true;
    } catch (cause) {
      if (request === detailRequest.current) show(cause instanceof Error ? cause.message : 'دریافت تیکت انجام نشد.', 'error');
      return false;
    } finally {
      if (request === detailRequest.current) setOpeningId(null);
    }
  };
  const closeTicket = async () => {
    if (busy) return;
    if (reply.trim() && !(await confirm({ title: 'بستن پنجرهٔ تیکت', message: 'پاسخی که نوشته‌اید هنوز ارسال نشده است. با بستن پنجره، متن پاسخ دور ریخته می‌شود.', confirmLabel: 'بستن و دور ریختن پاسخ', danger: true }))) return;
    detailRequest.current++;
    setSelected(null);
    setReply('');
  };
  const setStatus = async (status: string) => {
    if (!selected || busy) return;
    if (status.toLowerCase() === 'closed') {
      const hasDraft = Boolean(reply.trim());
      const message = hasDraft
        ? 'پاسخی که نوشته‌اید هنوز ارسال نشده است. با بستن تیکت، متن پاسخ دور ریخته می‌شود.'
        : 'این تیکت بسته می‌شود و امکان پاسخ‌دادن در این پنجره متوقف خواهد شد.';
      if (!(await confirm({
        title: 'بستن تیکت',
        message,
        confirmLabel: hasDraft ? 'بستن و دور ریختن پاسخ' : 'بستن تیکت',
        danger: true,
      }))) return;
    }
    setBusy(true);
    try { await api(`api/admin/operations/tickets/${get(selected, 'customerTicketId')}/status`, { method: 'PATCH', body: { status } }); if (status.toLowerCase() === 'closed') setReply(''); await open(Number(get(selected, 'customerTicketId')), false); await load(); show('وضعیت تیکت تغییر کرد.'); }
    catch (cause) { show(cause instanceof Error ? cause.message : 'تغییر وضعیت انجام نشد.', 'error'); }
    finally { setBusy(false); }
  };
  const ticketDialogRef = useDialogFocus<HTMLElement>(Boolean(selected), () => { void closeTicket(); });
  const send = async () => {
    if (!selected || !reply.trim() || busy) return;
    setBusy(true);
    try { await api(`api/admin/operations/tickets/${get(selected, 'customerTicketId')}/replies`, { method: 'POST', body: { body: reply.trim() } }); setReply(''); await open(Number(get(selected, 'customerTicketId'))); await load(); show('پاسخ ارسال شد.'); }
    catch (cause) { show(cause instanceof Error ? cause.message : 'ارسال پاسخ انجام نشد.', 'error'); }
    finally { setBusy(false); }
  };

  return <><div className="page-head"><div><div className="eyebrow">پشتیبانی</div><h1>مدیریت تیکت‌ها</h1><p>مشاهده گفت‌وگو، پاسخ پشتیبانی و کنترل وضعیت درخواست‌های کاربران.</p></div><button className="ghost" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} />بروزرسانی</button></div>
    <div className="toolbar"><div className="searchbox"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') applyFilters(); }} placeholder="موضوع، متن، دسته، شناسه تیکت یا کاربر" /></div><select className="select-filter" value={status} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}><option value="">همه وضعیت‌ها</option><option value="open">باز</option><option value="answered">پاسخ داده‌شده</option><option value="closed">بسته</option></select><button className="primary" type="button" onClick={applyFilters}>اعمال فیلتر</button></div>
    <div className="card table-card">{loading ? <div className="loading" role="status"><i /><span>در حال دریافت تیکت‌ها…</span></div> : loadError ? <div className="error-state" role="alert"><b>دریافت تیکت‌ها ناموفق بود</b><span>{loadError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : <div className="table-wrap"><table><thead><tr><th>شناسه</th><th>کاربر</th><th>موضوع</th><th>دسته</th><th>وضعیت</th><th>پاسخ‌ها</th><th>آخرین فعالیت</th><th>عملیات</th></tr></thead><tbody>{tickets.map(ticket => { const ticketId = Number(get(ticket, 'customerTicketId')); return <tr key={ticketId}><td>{ticketId}</td><td>{get(ticket, 'userId')}</td><td>{get(ticket, 'subject')}</td><td>{get(ticket, 'category')}</td><td><span className="badge info">{statusLabel(get(ticket, 'status'))}</span></td><td>{Number(get(ticket, 'replyCount') || 0).toLocaleString('fa-IR')}</td><td>{date(get(ticket, 'updatedAt') || get(ticket, 'createdAt'))}</td><td><button className="table-button" type="button" disabled={openingId !== null} aria-busy={openingId === ticketId} onClick={() => void open(ticketId)}>{openingId === ticketId ? 'در حال دریافت…' : 'مشاهده و پاسخ'}</button></td></tr>; })}</tbody></table>{!tickets.length && <div className="empty">{appliedSearch || status ? 'تیکتی با این فیلترها پیدا نشد.' : 'تیکتی ثبت نشده است.'}</div>}</div>}</div>
    {totalCount > pageSize && <div className="pagination"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}>قبلی</button><span>صفحه {page.toLocaleString('fa-IR')} از {Math.ceil(totalCount / pageSize).toLocaleString('fa-IR')}</span><button type="button" disabled={page * pageSize >= totalCount || loading} onClick={() => setPage(value => value + 1)}>بعدی</button></div>}
    {selected && <div className="drawer-layer" role="presentation" onMouseDown={() => { void closeTicket(); }}><aside ref={ticketDialogRef} tabIndex={-1} className="drawer ticket-drawer" role="dialog" aria-modal="true" aria-labelledby="support-ticket-title" onMouseDown={event => event.stopPropagation()}><header><div><b id="support-ticket-title">{get(selected, 'subject')}</b><span>تیکت #{get(selected, 'customerTicketId')} · کاربر {get(selected, 'userId')}</span></div><button type="button" aria-label="بستن پنجرهٔ تیکت" disabled={busy} onClick={() => { void closeTicket(); }}><X size={18} /></button></header><div className="ticket-drawer-content"><div className="ticket-toolbar"><Headphones size={18} /><label><span>وضعیت تیکت</span><select aria-label="وضعیت تیکت؛ با انتخاب، فوراً ذخیره می‌شود" value={get(selected, 'status')} disabled={busy} onChange={event => void setStatus(event.target.value)}><option value="open">باز</option><option value="answered">پاسخ داده‌شده</option><option value="closed">بسته</option></select></label><small>تغییر وضعیت بلافاصله ثبت می‌شود.</small></div><div className="ticket-conversation"><article data-support="false"><b>کاربر</b><time>{date(get(selected, 'createdAt'))}</time><p>{get(selected, 'message')}</p></article>{(Array.isArray(get(selected, 'replies')) ? get(selected, 'replies') : []).map((item: any) => <article key={get(item, 'customerTicketReplyId')} data-support={String(Boolean(get(item, 'isFromSupport')))}><b>{get(item, 'isFromSupport') ? 'پشتیبانی' : 'کاربر'}</b><time>{date(get(item, 'createdAt'))}</time><p>{get(item, 'body')}</p></article>)}</div>{get(selected, 'status') !== 'closed' && <div className="ticket-reply"><textarea aria-label="متن پاسخ پشتیبانی" rows={5} maxLength={5000} value={reply} disabled={busy} onChange={event => setReply(event.target.value)} placeholder="پاسخ پشتیبانی را بنویسید…"/><small className="ticket-reply-count">{reply.length.toLocaleString('fa-IR')} از ۵۰۰۰ نویسه</small><button className="primary" type="button" disabled={busy || !reply.trim()} onClick={() => void send()}><Send size={16} />ارسال پاسخ</button></div>}</div></aside></div>}
  </>;
}
