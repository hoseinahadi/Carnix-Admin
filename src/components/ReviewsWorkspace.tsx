'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronLeft, Flag, MessageCircle, Search, Send, SlidersHorizontal, Star, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import styles from './ReviewsWorkspace.module.css';

type FeedbackTab = 'reviews' | 'questions' | 'reports';
type FeedbackRow = Record<string, any>;
type StatusCount = { status?: string | null; answered?: boolean; count?: number };

const pick = (row: any, ...keys: string[]) => {
  for (const key of keys) {
    const actual = Object.keys(row ?? {}).find((name) => name.toLowerCase() === key.toLowerCase());
    if (actual && row[actual] !== undefined) return row[actual];
  }
  return undefined;
};

export function ReviewsWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [tab, setTab] = useState<FeedbackTab>('reviews');
  const [status, setStatus] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<StatusCount[]>([]);
  const [reportedCount, setReportedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const requestSequence = useRef(0);
  const pageSize = 20;

  const load = useCallback(async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    setError('');
    try {
      const isQuestions = tab === 'questions';
      const response = await api(isQuestions ? 'api/ProductQuestion/admin/all' : 'api/ProductReview/admin/all', {
        query: {
          page,
          pageSize,
          status: tab === 'reports' ? 'All' : status,
          sortBy: sortBy === 'oldest' ? 'date' : sortBy === 'rating' ? 'rating' : sortBy === 'answered' ? 'answered' : sortBy === 'reports' ? 'reports' : 'date',
          sortDirection: sortBy === 'oldest' ? 'asc' : 'desc',
          ...(searchTerm.trim() ? { query: searchTerm.trim() } : {}),
          ...(tab === 'reports' ? { reportedOnly: true } : {}),
        },
      });
      const data = pick(response, 'data') ?? response;
      const items = pick(data, isQuestions ? 'questions' : 'reviews');
      if (request !== requestSequence.current) return;
      setRows(Array.isArray(items) ? items : []);
      setTotal(Number(pick(data, 'totalCount') ?? 0));
      setStatusCounts(Array.isArray(pick(data, 'statusCounts')) ? pick(data, 'statusCounts') : []);
      setReportedCount(Number(pick(data, 'reportedCount') ?? 0));
    } catch (cause: any) {
      if (request !== requestSequence.current) return;
      setRows([]);
      setTotal(0);
      setError(cause?.message || 'دریافت بازخوردها ناموفق بود.');
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  }, [page, pageSize, searchTerm, sortBy, status, tab]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); setStatus('All'); setSortBy('newest'); setAnsweringId(null); setAnswer(''); }, [tab]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearchTerm(query);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const counts = useMemo(() => {
    if (tab === 'questions') {
      const pending = statusCounts.find((item) => item.answered === false)?.count ?? 0;
      const answered = statusCounts.find((item) => item.answered === true)?.count ?? 0;
      return { all: pending + answered, pending, answered };
    }
    const count = (name: string) => Number(statusCounts.find((item) => String(item.status).toLowerCase() === name.toLowerCase())?.count ?? 0);
    return { all: statusCounts.reduce((sum, item) => sum + Number(item.count ?? 0), 0), pending: count('Pending'), approved: count('Approved'), rejected: count('Rejected') };
  }, [statusCounts, tab]);

  const changeTab = (next: FeedbackTab) => {
    if (next === tab) return;
    setTab(next);
  };

  const moderate = async (id: number, next: 'Approved' | 'Rejected') => {
    if (!id || busyId !== null) return;
    setBusyId(id);
    try {
      await api(`api/ProductReview/admin/${id}/moderation`, { method: 'PATCH', body: { status: next } });
      show(next === 'Approved' ? 'نظر تأیید شد و برای نمایش آماده است.' : 'نظر رد شد.');
      await load();
    } catch (cause: any) {
      show(cause?.message || 'ذخیرهٔ وضعیت نظر ناموفق بود.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const sendAnswer = async (id: number) => {
    if (!id || !answer.trim() || busyId !== null) return;
    setBusyId(id);
    try {
      await api(`api/ProductQuestion/answer/${id}`, { method: 'POST', body: { answerText: answer.trim() } });
      show('پاسخ پرسش ثبت شد.');
      setAnswer('');
      setAnsweringId(null);
      await load();
    } catch (cause: any) {
      show(cause?.message || 'ثبت پاسخ ناموفق بود.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (row: FeedbackRow) => {
    const isQuestion = tab === 'questions';
    const id = Number(pick(row, isQuestion ? 'productQuestionId' : 'productReviewId', isQuestion ? 'questionId' : 'reviewId'));
    if (!id || busyId !== null) return;
    if (!(await confirm({
      title: isQuestion ? 'حذف پرسش' : 'حذف نظر',
      message: isQuestion ? 'پرسش از فهرست مدیریت و فروشگاه حذف شود؟' : 'نظر از فهرست مدیریت و فروشگاه حذف شود؟',
      confirmLabel: isQuestion ? 'حذف پرسش' : 'حذف نظر',
      danger: true,
    }))) return;
    setBusyId(id);
    try {
      await api(isQuestion ? `api/ProductQuestion/admin/${id}` : `api/ProductReview/admin/${id}`, { method: 'DELETE' });
      show(isQuestion ? 'پرسش حذف شد.' : 'نظر حذف شد.');
      if (rows.length === 1 && page > 1) setPage((value) => value - 1);
      else await load();
    } catch (cause: any) {
      show(cause?.message || 'حذف بازخورد ناموفق بود.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const formatDate = (value: unknown) => value
    ? new Date(String(value)).toLocaleDateString('fa-IR', { year: 'numeric', month: 'short', day: 'numeric' })
    : '—';

  const statusLabel = (row: FeedbackRow) => {
    if (tab === 'questions') return Number(pick(row, 'answerCount') ?? 0) > 0 ? 'پاسخ داده‌شده' : 'در انتظار پاسخ';
    const value = String(pick(row, 'reviewStatus', 'status') ?? 'Pending');
    return value === 'Approved' ? 'تأییدشده' : value === 'Rejected' ? 'ردشده' : 'در انتظار بررسی';
  };

  const tabItems: Array<{ id: FeedbackTab; title: string; count: number; icon: typeof Star }> = [
    { id: 'reviews', title: 'نظرات', count: counts.all, icon: Star },
    { id: 'questions', title: 'پرسش‌ها', count: counts.all, icon: MessageCircle },
    { id: 'reports', title: 'گزارش تخلف', count: reportedCount, icon: Flag },
  ];

  return <div className={styles.workspace}>
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}>محتوا و سایت</span><h1>نظرات و پرسش‌ها</h1><p>بازخورد مشتریان را یکجا بررسی کنید، نظرهای گزارش‌شده را رسیدگی کنید و به پرسش‌ها پاسخ دهید.</p></div>
      <div className={styles.summary}><span>در این فهرست</span><b>{total.toLocaleString('fa-IR')}</b><span>{tab === 'reviews' ? 'نظر' : tab === 'questions' ? 'پرسش' : 'گزارش'}</span></div>
    </header>

    <nav className={styles.tabs} aria-label="نوع بازخورد">
      {tabItems.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? styles.activeTab : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => changeTab(item.id)}><Icon size={16}/><span>{item.title}</span><b>{item.count.toLocaleString('fa-IR')}</b></button>; })}
    </nav>

    <section className={styles.toolbar} aria-label="جست‌وجو و فیلتر بازخورد">
      <label className={styles.search}><Search size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="متن، نام کاربر یا قطعه" aria-label="جست‌وجوی متن، نام کاربر یا قطعه"/><kbd>/</kbd></label>
      <button className={`${styles.toolButton} ${sortBy !== 'newest' ? styles.toolActive : ''}`} type="button" aria-label="مرتب‌سازی" title="مرتب‌سازی" aria-expanded={controlsOpen} onClick={() => setControlsOpen(value => !value)}><ArrowDownUp size={16}/></button>
      <button className={`${styles.toolButton} ${status !== 'All' ? styles.toolActive : ''}`} type="button" aria-label="فیلتر" title="فیلتر" aria-expanded={controlsOpen} onClick={() => setControlsOpen(value => !value)}><SlidersHorizontal size={16}/></button>
      <button className={styles.refresh} type="button" disabled={loading} onClick={() => void load()}><span aria-hidden="true">↻</span>به‌روزرسانی</button>
    </section>
    {controlsOpen && <section className={styles.controlsPanel} aria-label="مرتب‌سازی و فیلتر بازخورد">
      <label>مرتب‌سازی<select value={sortBy} onChange={event => { setSortBy(event.target.value); setPage(1); }}>
        <option value="newest">جدیدترین اول</option><option value="oldest">قدیمی‌ترین اول</option>
        {tab === 'reviews' && <option value="rating">بالاترین امتیاز</option>}
        {tab === 'reports' && <option value="reports">بیشترین گزارش</option>}
        {tab === 'questions' && <option value="answered">پاسخ‌داده‌شده‌ها اول</option>}
      </select></label>
      {tab !== 'reports' && <label>وضعیت<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="All">همه وضعیت‌ها</option>
        {tab === 'questions' ? <><option value="Pending">در انتظار پاسخ</option><option value="Answered">پاسخ داده‌شده</option></> : <><option value="Pending">در انتظار بررسی</option><option value="Approved">تأییدشده</option><option value="Rejected">ردشده</option></>}
      </select></label>}
      {(status !== 'All' || sortBy !== 'newest') && <button type="button" className={styles.resetControls} onClick={() => { setStatus('All'); setSortBy('newest'); setPage(1); }}><X size={14}/>پاک‌کردن</button>}
    </section>}

    {error ? <div className={styles.error} role="alert"><b>بارگذاری بازخوردها انجام نشد</b><span>{error}</span><button type="button" onClick={() => void load()}>تلاش دوباره</button></div> : <section className={styles.tableCard} aria-label={tabItems.find((item) => item.id === tab)?.title}>
      <div className={styles.tableScroll}><table><thead><tr><th>قطعه</th><th>{tab === 'questions' ? 'متن پرسش' : 'متن نظر'}</th><th>کاربر</th><th>تاریخ</th><th>وضعیت</th><th>عملیات</th></tr></thead>
        <tbody>{loading ? <tr><td colSpan={6} className={styles.center}>در حال دریافت بازخوردها…</td></tr> : rows.length === 0 ? <tr><td colSpan={6} className={styles.center}>موردی برای نمایش پیدا نشد.</td></tr> : rows.map((row, index) => {
          const isQuestion = tab === 'questions';
          const id = Number(pick(row, isQuestion ? 'productQuestionId' : 'productReviewId', isQuestion ? 'questionId' : 'reviewId'));
          const body = String(pick(row, isQuestion ? 'questionText' : 'content', 'text') ?? 'متنی برای این بازخورد ثبت نشده است.');
          const state = statusLabel(row);
          const flagged = Number(pick(row, 'reportCount') ?? 0) > 0;
          const expanded = isQuestion && answeringId === id;
          return <tr key={id || index} className={expanded ? styles.expandedRow : ''}>
            <td data-label="قطعه"><b>{pick(row, 'productName') ?? 'محصول حذف‌شده'}</b>{!isQuestion && Number(pick(row, 'rating')) > 0 && <span className={styles.rating}><Star size={12} fill="currentColor"/>{Number(pick(row, 'rating')).toLocaleString('fa-IR')} از ۵</span>}</td>
            <td data-label={isQuestion ? 'متن پرسش' : 'متن نظر'}><p className={styles.bodyText}>{body}</p>{flagged && <span className={styles.flagCount}><Flag size={12}/> {Number(pick(row, 'reportCount')).toLocaleString('fa-IR')} گزارش</span>}</td>
            <td data-label="کاربر">{pick(row, 'userName') ?? `کاربر ${index + 1}`}</td>
            <td data-label="تاریخ">{formatDate(pick(row, 'createdAt'))}</td>
            <td data-label="وضعیت"><span className={`${styles.badge} ${state === 'تأییدشده' || state === 'پاسخ داده‌شده' ? styles.good : state === 'ردشده' ? styles.rejected : styles.pending}`}>{state}</span></td>
            <td data-label="عملیات"><div className={styles.actions}>
              {isQuestion ? <button type="button" className={styles.action} onClick={() => { setAnsweringId(expanded ? null : id); setAnswer(''); }}>{expanded ? 'بستن پاسخ' : 'پاسخ'}</button> : <>
                {String(pick(row, 'reviewStatus')) !== 'Approved' && <button type="button" className={styles.action} disabled={busyId === id} onClick={() => void moderate(id, 'Approved')}>{busyId === id ? 'در حال ذخیره…' : 'تأیید'}</button>}
                {tab === 'reports' && String(pick(row, 'reviewStatus')) !== 'Rejected' && <button type="button" className={styles.action} disabled={busyId === id} onClick={() => void moderate(id, 'Rejected')}>رد</button>}
              </>}
              <button type="button" className={styles.delete} aria-label={isQuestion ? 'حذف پرسش' : 'حذف نظر'} disabled={busyId === id} onClick={() => void remove(row)}><Trash2 size={14}/></button>
            </div>{expanded && <div className={styles.answerEditor}><textarea rows={3} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="پاسخ روشن و کامل برای مشتری بنویسید…" aria-label="متن پاسخ"/><button type="button" disabled={!answer.trim() || busyId === id} onClick={() => void sendAnswer(id)}><Send size={14}/>{busyId === id ? 'در حال ارسال…' : 'ثبت پاسخ'}</button></div>}</td>
          </tr>;
        })}</tbody>
      </table></div>
      <footer className={styles.pagination}><span>{total.toLocaleString('fa-IR')} مورد</span><div><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>قبلی</button><span>صفحه {page.toLocaleString('fa-IR')} از {Math.max(1, Math.ceil(total / pageSize)).toLocaleString('fa-IR')}</span><button type="button" disabled={page * pageSize >= total || loading} onClick={() => setPage((value) => value + 1)}>بعدی<ChevronLeft size={14}/></button></div></footer>
    </section>}
  </div>;
}
