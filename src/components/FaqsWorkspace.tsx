'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Plus } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import styles from './FaqsWorkspace.module.css';

type Faq = Record<string, unknown>;
type Draft = { question: string; answer: string; category: string; displayOrder: string; isActive: boolean };
const emptyDraft: Draft = { question: '', answer: '', category: '', displayOrder: '0', isActive: true };
const value = (row: Faq, key: string) => {
  const actual = Object.keys(row).find(name => name.toLocaleLowerCase() === key.toLocaleLowerCase());
  return actual ? row[actual] : undefined;
};
const toDraft = (row: Faq): Draft => ({
  question: String(value(row, 'question') ?? ''), answer: String(value(row, 'answer') ?? ''),
  category: String(value(row, 'category') ?? ''), displayOrder: String(value(row, 'displayOrder') ?? 0),
  isActive: Boolean(value(row, 'isActive')),
});

export function FaqsWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<Faq[]>([]);
  const [query, setQuery] = useState('');
  const [visibility, setVisibility] = useState<'all' | 'active' | 'hidden'>('all');
  const [preview, setPreview] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [savedDraft, setSavedDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(savedDraft), [draft, savedDraft]);
  useAdminUnsavedChanges('faqs-editor', dirty, 'ویرایش پرسش متداول');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setRows(unwrapList(await api('api/admin/faqs'))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'دریافت پرسش‌ها ناموفق بود.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('fa');
    return rows.filter(row => (visibility === 'all' || Boolean(value(row, 'isActive')) === (visibility === 'active')) && (!term || `${value(row, 'question') ?? ''} ${value(row, 'answer') ?? ''} ${value(row, 'category') ?? ''}`.toLocaleLowerCase('fa').includes(term)));
  }, [rows, query, visibility]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const beginEdit = async (row: Faq) => {
    if (dirty && !(await confirm({ title: 'تغییر ذخیره‌نشده', message: 'پیش‌نویس فعلی ذخیره نشده است. با بازکردن پرسش دیگر، این تغییرها کنار گذاشته می‌شوند.', confirmLabel: 'بازکردن پرسش دیگر', danger: true }))) return;
    const nextDraft = toDraft(row);
    setEditingId(Number(value(row, 'faqId')));
    setDraft(nextDraft);
    setSavedDraft(nextDraft);
    setFormError('');
  };
  const cancelEdit = async (force = false) => {
    if (!force && dirty && !(await confirm({ title: 'کنارگذاشتن پیش‌نویس', message: 'تغییرهای ذخیره‌نشدهٔ پرسش حذف می‌شوند. ادامه می‌دهید؟', confirmLabel: 'دور ریختن تغییرها', danger: true }))) return;
    setEditingId(null);
    setDraft(emptyDraft);
    setSavedDraft(emptyDraft);
    setFormError('');
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const order = Number(draft.displayOrder);
    if (!draft.question.trim() || !draft.answer.trim() || !draft.category.trim() || !Number.isInteger(order) || order < 0) {
      setFormError('پرسش، پاسخ، دسته‌بندی و ترتیب نمایش معتبر را وارد کنید.');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = { question: draft.question.trim(), answer: draft.answer.trim(), category: draft.category.trim(), displayOrder: order, isActive: draft.isActive };
    try {
      await api(editingId ? `api/admin/faqs/${editingId}` : 'api/admin/faqs', { method: editingId ? 'PUT' : 'POST', body: payload });
      await cancelEdit(true);
      await load();
      show(editingId ? 'پرسش ویرایش شد.' : 'پرسش ثبت شد.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'ذخیرهٔ پرسش ناموفق بود.';
      setFormError(message);
      show(message, 'error');
    } finally { setSaving(false); }
  };
  const remove = async (row: Faq) => {
    const id = Number(value(row, 'faqId'));
    if (!id || !(await confirm({ title: 'حذف پرسش', message: `پرسش «${String(value(row, 'question') ?? '')}» حذف شود؟`, confirmLabel: 'حذف پرسش', danger: true }))) return;
    try {
      await api(`api/admin/faqs/${id}`, { method: 'DELETE' });
      if (editingId === id) await cancelEdit(true);
      await load();
      show('پرسش حذف شد.');
    } catch (cause) { show(cause instanceof Error ? cause.message : 'حذف پرسش ناموفق بود.', 'error'); }
  };

  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>پرسش‌های متداول</h1><p>پرسش‌های راهنمای فروشگاه را دسته‌بندی و مرتب کنید؛ قبل از انتشار، نمایش پاسخ را پیش‌نمایش کنید.</p></div><div className={styles.pageActions}><button type="button" className="ghost" onClick={() => void load()} disabled={loading}>به‌روزرسانی</button><button type="button" className="primary" onClick={() => void cancelEdit()}><Plus size={15}/>پرسش جدید</button></div></div>
    <div className={styles.layout}>
      <section className={`card ${styles.list}`}><div className={styles.listHead}><div><h2>فهرست پرسش‌ها</h2><small>{filtered.length.toLocaleString('fa-IR')} مورد از {rows.length.toLocaleString('fa-IR')}</small></div><label className={styles.search}><span>جست‌وجو</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="پرسش، پاسخ یا دسته‌بندی" /></label></div>
        <nav className={styles.visibilityTabs} aria-label="فیلتر وضعیت پرسش"><button type="button" className={visibility === 'all' ? styles.selectedVisibility : ''} aria-pressed={visibility === 'all'} onClick={() => setVisibility('all')}>همه <b>{rows.length.toLocaleString('fa-IR')}</b></button><button type="button" className={visibility === 'active' ? styles.selectedVisibility : ''} aria-pressed={visibility === 'active'} onClick={() => setVisibility('active')}>قابل نمایش <b>{rows.filter(row => Boolean(value(row, 'isActive'))).length.toLocaleString('fa-IR')}</b></button><button type="button" className={visibility === 'hidden' ? styles.selectedVisibility : ''} aria-pressed={visibility === 'hidden'} onClick={() => setVisibility('hidden')}>پنهان <b>{rows.filter(row => !Boolean(value(row, 'isActive'))).length.toLocaleString('fa-IR')}</b></button></nav>
        {loading ? <div className="loading" role="status"><i/><span>در حال دریافت پرسش‌ها…</span></div> : error ? <div className="error-state" role="alert"><b>دریافت پرسش‌ها ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : filtered.length ? <div className={styles.rows}>{filtered.map((row, index) => {
          const id = Number(value(row, 'faqId')) || index;
          return <article key={id}><header><div><h3>{String(value(row, 'question') ?? 'پرسش بدون عنوان')}</h3><span>{String(value(row, 'category') ?? 'بدون دسته')} · ترتیب {String(value(row, 'displayOrder') ?? 0)}</span></div><span className={Boolean(value(row, 'isActive')) ? styles.activeBadge : styles.inactiveBadge}>{Boolean(value(row, 'isActive')) ? 'فعال' : 'غیرفعال'}</span></header><p>{String(value(row, 'answer') ?? '')}</p><footer><button type="button" className="ghost" onClick={() => void beginEdit(row)}>ویرایش</button><button type="button" className={styles.delete} onClick={() => void remove(row)}>حذف</button></footer></article>;
        })}</div> : <div className="empty">{query.trim() ? 'پرسشی با این عبارت پیدا نشد.' : 'هنوز پرسشی ثبت نشده است.'}</div>}
      </section>
      <form className={`card ${styles.editor}`} onSubmit={event => void submit(event)}><header><div><h2>{editingId ? 'ویرایش پرسش' : 'افزودن پرسش'}</h2><small>{dirty ? 'تغییر ذخیره‌نشده دارید؛ قبل از خروج آن را ثبت کنید.' : 'پرسش و پاسخ کوتاه و روشن برای مشتری بنویسید.'}</small></div>{editingId && <button type="button" className="ghost" onClick={() => void cancelEdit()}>پرسش تازه</button>}</header>
        {formError && <p className={styles.error} role="alert">{formError}</p>}
        <label>پرسش<input required maxLength={1000} value={draft.question} onChange={event => setDraft(current => ({ ...current, question: event.target.value }))}/></label>
        <label>پاسخ<textarea required maxLength={10000} rows={6} value={draft.answer} onChange={event => setDraft(current => ({ ...current, answer: event.target.value }))}/></label>
        <div className={styles.formGrid}><label>دسته‌بندی<input required maxLength={100} list="faq-categories" value={draft.category} onChange={event => setDraft(current => ({ ...current, category: event.target.value }))}/><datalist id="faq-categories">{[...new Set(rows.map(row => String(value(row, 'category') ?? '')).filter(Boolean))].map(category => <option key={category} value={category}/>)}</datalist></label><label>ترتیب نمایش<input type="number" min="0" step="1" required value={draft.displayOrder} onChange={event => setDraft(current => ({ ...current, displayOrder: event.target.value }))}/></label></div>
        <label className={styles.toggle}><input type="checkbox" checked={draft.isActive} onChange={event => setDraft(current => ({ ...current, isActive: event.target.checked }))}/> در سایت نمایش داده شود</label>
        <div className={styles.editorActions}><button type="button" className="ghost" onClick={() => setPreview(true)}><Eye size={15}/>پیش‌نمایش پرسش</button><button type="submit" className="primary" disabled={saving}>{saving ? 'در حال ذخیره…' : editingId ? 'ذخیرهٔ تغییرها' : 'ثبت پرسش'}</button></div>
      </form>
    </div>
    {preview && <div className={styles.previewBackdrop} role="presentation" onClick={event => { if (event.currentTarget === event.target) setPreview(false); }}><section className={styles.previewDialog} role="dialog" aria-modal="true" aria-labelledby="faq-preview-title"><header><span><Eye size={16}/>پیش‌نمایش پرسش</span><button type="button" aria-label="بستن پیش‌نمایش" onClick={() => setPreview(false)}>×</button></header><article><small>{draft.category || 'دسته‌بندی پرسش'}</small><h2 id="faq-preview-title">{draft.question || 'متن پرسش در اینجا نمایش داده می‌شود.'}</h2><p>{draft.answer || 'پاسخ ثبت‌شده پس از انتشار زیر پرسش دیده می‌شود.'}</p><span className={draft.isActive ? styles.activeBadge : styles.inactiveBadge}>{draft.isActive ? 'قابل نمایش در سایت' : 'پنهان از سایت'}</span></article><footer><button type="button" className="ghost" onClick={() => setPreview(false)}>بازگشت به ویرایش</button></footer></section></div>}
  </>;
}
