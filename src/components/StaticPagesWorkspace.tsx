'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Globe2, Send } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import styles from './StaticPagesWorkspace.module.css';

type Section = { title: string; body: string };
type PageDraft = { title: string; lead: string; sections: Section[]; isPublished: boolean };
type PageOption = { slug: string; label: string };
const pages: PageOption[] = [
  { slug: 'about', label: 'دربارهٔ ما' },
  { slug: 'rules', label: 'قوانین و مقررات' },
  { slug: 'privacy', label: 'حریم خصوصی' },
];
const emptyDraft: PageDraft = { title: '', lead: '', sections: [], isPublished: false };
const field = (row: Record<string, unknown>, key: string) => {
  const actual = Object.keys(row).find(name => name.toLocaleLowerCase() === key.toLocaleLowerCase());
  return actual ? row[actual] : undefined;
};

export function StaticPagesWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [slug, setSlug] = useState(pages[0].slug);
  const [draft, setDraft] = useState<PageDraft>(emptyDraft);
  const [saved, setSaved] = useState<PageDraft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [previewMode, setPreviewMode] = useState<'preview' | 'publish' | null>(null);
  const requestSequence = useRef(0);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  useAdminUnsavedChanges('static-pages', loaded && dirty, 'صفحه‌های ثابت');

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const load = useCallback(async (targetSlug: string) => {
    const request = ++requestSequence.current;
    setLoading(true);
    setLoaded(false);
    setError('');
    try {
      const raw = await api<Record<string, unknown>>(`api/public-content/admin/pages/${encodeURIComponent(targetSlug)}`);
      if (request !== requestSequence.current) return;
      const sectionsRaw = field(raw, 'sectionsJson');
      let sections: Section[] = [];
      try {
        const parsed = typeof sectionsRaw === 'string' ? JSON.parse(sectionsRaw) : sectionsRaw;
        if (Array.isArray(parsed)) sections = parsed.map(item => ({
          title: String(field(item ?? {}, 'title') ?? ''), body: String(field(item ?? {}, 'body') ?? ''),
        }));
      } catch { sections = []; }
      const next: PageDraft = {
        title: String(field(raw, 'title') ?? ''),
        lead: String(field(raw, 'lead') ?? ''),
        sections,
        isPublished: Boolean(field(raw, 'isPublished')),
      };
      setDraft(next);
      setSaved(next);
      setLoaded(true);
    } catch (cause) {
      if (request !== requestSequence.current) return;
      setError(cause instanceof Error ? cause.message : 'دریافت صفحه ناموفق بود.');
    } finally { if (request === requestSequence.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void load(slug);
    return () => { requestSequence.current++; };
  }, [load, slug]);

  const changePage = async (next: string) => {
    if (dirty && !(await confirm({ title: 'تغییر صفحه', message: 'تغییرهای ذخیره‌نشده کنار گذاشته شوند؟', confirmLabel: 'تغییر صفحه', danger: true }))) return;
    setSlug(next);
  };
  const save = async (publish = false) => {
    const nextDraft = publish ? { ...draft, isPublished: true } : draft;
    if (!nextDraft.title.trim() || !nextDraft.lead.trim() || nextDraft.sections.some(section => !section.title.trim() || !section.body.trim())) {
      show('عنوان، مقدمه و عنوان و متن همهٔ بخش‌ها را کامل کنید.', 'error');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api(`api/public-content/pages/${encodeURIComponent(slug)}`, { method: 'PUT', body: {
        title: nextDraft.title.trim(), lead: nextDraft.lead.trim(), sections: nextDraft.sections.map(section => ({ title: section.title.trim(), body: section.body.trim() })), isPublished: nextDraft.isPublished,
      } });
      setDraft(nextDraft);
      setSaved(nextDraft);
      setPreviewMode(null);
      show(publish ? 'صفحه با موفقیت منتشر شد.' : 'صفحهٔ ثابت ذخیره شد.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'ذخیرهٔ صفحه ناموفق بود.';
      setError(message);
      show(message, 'error');
    } finally { setSaving(false); }
  };
  const updateSection = (index: number, key: keyof Section, value: string) => setDraft(current => ({
    ...current, sections: current.sections.map((section, row) => row === index ? { ...section, [key]: value } : section),
  }));
  const moveSection = (index: number, direction: -1 | 1) => setDraft(current => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= current.sections.length) return current;
    const sections = [...current.sections];
    [sections[index], sections[nextIndex]] = [sections[nextIndex], sections[index]];
    return { ...current, sections };
  });

  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>صفحه‌های ثابت</h1><p>مقدمه، بخش‌های صفحه و وضعیت نمایش صفحه‌های عمومی سایت را مدیریت کنید.</p></div></div>
    <nav className={styles.tabs} aria-label="انتخاب صفحهٔ ثابت">{pages.map(page => <button key={page.slug} type="button" className={slug === page.slug ? styles.active : ''} aria-current={slug === page.slug ? 'page' : undefined} onClick={() => changePage(page.slug)}>{page.label}</button>)}</nav>
    {loading && !loaded ? <div className="card loading" role="status"><i/><span>در حال دریافت صفحه…</span></div> : error && !loaded ? <div className="card error-state" role="alert"><b>دریافت صفحه ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load(slug)}>تلاش مجدد</button></div> : <form className={`card ${styles.form}`} onSubmit={event => { event.preventDefault(); void save(false); }}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <label>عنوان صفحه<input required maxLength={200} value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))}/></label>
      <label>مقدمه<textarea required rows={3} value={draft.lead} onChange={event => setDraft(current => ({ ...current, lead: event.target.value }))}/></label>
      <div className={styles.sectionHeading}><div><h2>بخش‌های صفحه</h2><small>ترتیب این فهرست، ترتیب نمایش بخش‌ها را مشخص می‌کند.</small></div><button type="button" className="ghost" onClick={() => setDraft(current => ({ ...current, sections: [...current.sections, { title: '', body: '' }] }))}>افزودن بخش</button></div>
      {draft.sections.length ? <div className={styles.sections}>{draft.sections.map((section, index) => <fieldset key={index}><legend>{(index + 1).toLocaleString('fa-IR')} · {section.title || 'بخش جدید'}</legend><div className={styles.sectionActions}><button type="button" className={styles.iconButton} aria-label={`انتقال بخش ${index + 1} به بالا`} disabled={index === 0} onClick={() => moveSection(index, -1)}><ArrowUp size={15}/></button><button type="button" className={styles.iconButton} aria-label={`انتقال بخش ${index + 1} به پایین`} disabled={index === draft.sections.length - 1} onClick={() => moveSection(index, 1)}><ArrowDown size={15}/></button><button type="button" className={styles.remove} aria-label={`حذف بخش ${index + 1}`} onClick={() => setDraft(current => ({ ...current, sections: current.sections.filter((_, row) => row !== index) }))}>حذف بخش</button></div><label>عنوان<input value={section.title} onChange={event => updateSection(index, 'title', event.target.value)}/></label><label>متن<textarea rows={4} value={section.body} onChange={event => updateSection(index, 'body', event.target.value)}/></label></fieldset>)}</div> : <p className={styles.empty}>برای این صفحه بخشی ثبت نشده است؛ می‌توانید بخش تازه اضافه کنید.</p>}
      <footer><span role="status">{dirty ? 'تغییر ذخیره‌نشده دارید.' : 'همهٔ تغییرها ذخیره شده‌اند.'}</span><div className={styles.footerActions}><button type="button" className="ghost" onClick={() => setPreviewMode('preview')}><Eye size={15}/>پیش‌نمایش</button><button type="submit" className="ghost" disabled={saving || !dirty}>{saving ? 'در حال ذخیره…' : 'ذخیرهٔ تغییرها'}</button><button type="button" className="primary" disabled={saving} onClick={() => setPreviewMode('publish')}><Send size={15}/>بازبینی و انتشار</button></div></footer>
    </form>}
    {previewMode && <div className={styles.modalBackdrop} role="presentation" onClick={event => { if (event.target === event.currentTarget && !saving) setPreviewMode(null); }}><section className={styles.previewModal} role="dialog" aria-modal="true" aria-labelledby="static-page-preview-title"><header><span><Eye size={17}/>{previewMode === 'publish' ? 'بازبینی و انتشار' : 'پیش‌نمایش صفحه'}</span><button type="button" aria-label="بستن پیش‌نمایش" onClick={() => setPreviewMode(null)}>×</button></header><div className={styles.previewBody}><div className={styles.previewEyebrow}><Globe2 size={14}/>{pages.find(page => page.slug === slug)?.label}</div><h2 id="static-page-preview-title">{draft.title || 'عنوان صفحه'}</h2><p className={styles.previewLead}>{draft.lead || 'مقدمهٔ صفحه در اینجا نمایش داده می‌شود.'}</p>{draft.sections.map((section, index) => <section key={index}><h3>{section.title || `بخش ${(index + 1).toLocaleString('fa-IR')}`}</h3><p>{section.body || 'متن این بخش هنوز نوشته نشده است.'}</p></section>)}<div className={`${styles.publishStatus} ${draft.isPublished ? styles.published : ''}`}>{draft.isPublished ? 'این صفحه اکنون منتشر است.' : 'این صفحه هنوز منتشر نشده است.'}</div></div><footer><button type="button" className="ghost" disabled={saving} onClick={() => setPreviewMode(null)}>بازگشت به ویرایش</button>{previewMode === 'publish' && <button type="button" className="primary" disabled={saving} onClick={() => void save(true)}>{saving ? 'در حال انتشار…' : draft.isPublished ? 'ذخیره و انتشار تغییرها' : 'ذخیره و انتشار صفحه'}</button>}</footer></section></div>}
  </>;
}
