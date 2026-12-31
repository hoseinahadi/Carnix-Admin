'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, API_BASE, unwrapData, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { ArticlePublishingGuide } from './ArticlePublishingGuide';
import {CatalogDropdown} from './CatalogDropdown';
import { AdminImage } from './AdminImage';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { formatTehranDate, formatTehranTime } from '@/lib/tehran-date';

type EditorForm = {
  contentTypeId: string; contentTemplateId: string; title: string; body: string; slug: string;
  pageTitle: string; metaDescription: string; metaKeywords: string; canonicalUrl: string; blocks: string; coverUrl: string; coverAlt: string; articleCategory: string;
};
const emptyForm: EditorForm = { contentTypeId: '', contentTemplateId: '', title: '', body: '', slug: '', pageTitle: '', metaDescription: '', metaKeywords: '', canonicalUrl: '', blocks: '[]', coverUrl: '', coverAlt: '', articleCategory: '' };
const field = (obj: any, name: string) => obj?.[name] ?? obj?.[name[0].toUpperCase() + name.slice(1)];
const envelopeData = (value: any) => field(value, 'mainResults') ?? field(value, 'data') ?? field(value, 'result') ?? value;
const isCover = (block: any) => field(block, 'blockName') === 'article-cover';
const isCoverAlt = (block: any) => field(block, 'blockName') === 'article-cover-alt';
const isCategory = (block: any) => field(block, 'blockName') === 'article-category';
const isArticleMetadata = (block: any) => isCover(block) || isCoverAlt(block) || isCategory(block);
const toForm = (value: any): EditorForm => {
  const seo = field(value, 'seoMetadata') || {};
  const blocks = field(value, 'blocks') || [];
  return {
    contentTypeId: String(field(value, 'contentTypeId') ?? ''), contentTemplateId: String(field(value, 'contentTemplateId') ?? ''),
    title: field(value, 'title') || '', body: field(value, 'body') || '', slug: field(seo, 'slug') || '',
    pageTitle: field(seo, 'pageTitle') || '', metaDescription: field(seo, 'metaDescription') || '',
    metaKeywords: field(seo, 'metaKeywords') || '', canonicalUrl: field(seo, 'canonicalUrl') || '',
    coverUrl: field(blocks.find(isCover), 'blockContent') || '',
    coverAlt: field(blocks.find(isCoverAlt), 'blockContent') || '',
    articleCategory: field(blocks.find(isCategory), 'blockContent') || '',
    blocks: JSON.stringify(blocks.filter((block: any) => !isArticleMetadata(block)), null, 2),
  };
};

export function ArticleContentManager() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState('');
  const [draftSortBy, setDraftSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({ all: 0, Draft: 0, Review: 0, Published: 0 });
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [reload, setReload] = useState(0);
  const [categoryError, setCategoryError] = useState('');
  const [types, setTypes] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [articleCategories, setArticleCategories] = useState<string[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const optionsRequestInFlight = useRef(false);
  const categoriesRequestInFlight = useRef(false);
  const loadEditorOptions = async () => {
    if (optionsRequestInFlight.current) return;
    optionsRequestInFlight.current = true;
    setOptionsLoading(true);
    setOptionsError('');
    try {
      const result: any = unwrapData(await api('api/ContentManager/editor-options'));
      setTypes(Array.isArray(result.types) ? result.types : []);
      setTemplates(Array.isArray(result.templates) ? result.templates : []);
    } catch { setOptionsError('دریافت نوع محتوا و قالب ناموفق بود.'); }
    finally { optionsRequestInFlight.current = false; setOptionsLoading(false); }
  };
  const loadArticleCategories = async () => {
    if (categoriesRequestInFlight.current) return;
    categoriesRequestInFlight.current = true;
    setCategoriesLoading(true);
    setCategoryError('');
    try {
      const result: any = unwrapData(await api('api/ContentManager/article-categories'));
      setArticleCategories(Array.isArray(result.categories) ? result.categories : []);
    } catch { setCategoryError('پیشنهاد دسته‌ها دریافت نشد. همچنان می‌توانید نام دسته را بنویسید.'); }
    finally { categoriesRequestInFlight.current = false; setCategoriesLoading(false); }
  };
  const loadOptions = () => Promise.all([loadEditorOptions(), loadArticleCategories()]);
  useEffect(() => { void loadOptions(); }, []);
  const [showGuide, setShowGuide] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'article' | 'seo' | 'blocks' | 'preview' | 'guide'>('article');
  const [form, setForm] = useState<EditorForm>(emptyForm);
  const [savedForm, setSavedForm] = useState<EditorForm>(emptyForm);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [pendingCoverUpload, setPendingCoverUpload] = useState<{ file: File; url: string } | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [loadingEditor, setLoadingEditor] = useState(false);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const editorRequest = useRef(0);
  const editorDialogRef = useDialogFocus<HTMLElement>(editorOpen, () => { void closeEditor(); });

  useEffect(() => {
    if (!coverFile) { setCoverPreview(''); return; }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const load = () => setReload(value => value + 1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearchTerm(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    void api('api/ContentManager/all', {
      query: { page, pageSize: 50, status, search: searchTerm, category, sortBy },
      signal: controller.signal,
    }).then(response => {
      if (controller.signal.aborted) return;
      setRows(unwrapList(response));
      setTotal(Number(field(envelopeData(response), 'totalCount') || 0));
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message || 'دریافت مقاله‌ها ناموفق بود.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page, status, searchTerm, category, sortBy, reload]);
  useEffect(() => {
    let cancelled = false;
    const statuses = ['', 'Draft', 'Review', 'Published'] as const;
    void Promise.all(statuses.map(async value => {
      try {
        const response = await api('api/ContentManager/all', { query: { page: 1, pageSize: 1, status: value } });
        return [value || 'all', Number(field(envelopeData(response), 'totalCount') || 0)] as const;
      } catch { return [value || 'all', 0] as const; }
    })).then(entries => {
      if (!cancelled) setStatusCounts(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [reload]);

  const updateForm = (key: keyof EditorForm, value: string) =>
    setForm(current => ({ ...current, [key]: value }));
  const isDirty = JSON.stringify(form) !== JSON.stringify(savedForm) || coverFile !== null;
  useAdminUnsavedChanges('article-editor', editorOpen && isDirty, 'فرم مقاله');
  useEffect(() => {
    if (!editorOpen || (!isDirty && !saving && !uploadingCover)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editorOpen, isDirty, saving, uploadingCover]);
  useEffect(() => () => { editorRequest.current++; }, []);
  const closeEditor = async () => {
    if (saving || uploadingCover) return;
    if (isDirty && !(await confirm({ title: 'تغییرات ذخیره‌نشده', message: 'تغییرات مقاله ذخیره نشده است. بدون ذخیره بسته شود؟', confirmLabel: 'بستن بدون ذخیره', danger: true }))) return;
    editorRequest.current++;
    setLoadingEditor(false);
    setEditorOpen(false);
    setEditingId(null);
    setForm(emptyForm);
    setSavedForm(emptyForm);
    setCoverFile(null);
    setPendingCoverUpload(null);
    setActiveTab('article');
  };
  const startCreate = () => {
    editorRequest.current++;
    setLoadingEditor(false);
    setEditingId(null);
    setSavedAt('');
    setForm(emptyForm);
    setSavedForm(emptyForm);
    setCoverFile(null);
    setPendingCoverUpload(null);
    setActiveTab('article');
    setEditorOpen(true);
  };
  const startEdit = async (row: any) => {
    const id = Number(field(row, 'dynamicContentId') ?? field(row, 'id'));
    if (!Number.isInteger(id) || id <= 0) { show('شناسه مقاله معتبر نیست.', 'error'); return; }
    const request = ++editorRequest.current;
    setForm(emptyForm); setSavedForm(emptyForm);
    setCoverFile(null); setPendingCoverUpload(null);
    setEditingId(id); setSavedAt(''); setEditorOpen(true); setLoadingEditor(true); setActiveTab('article');
    try {
      const response = await api(`api/ContentManager/${id}`);
      if (request !== editorRequest.current) return;
      const data = envelopeData(response);
      const loaded = toForm(data);
      setForm(loaded);
      setSavedForm(loaded);
    } catch (error: any) { if (request === editorRequest.current) { show(error.message || 'دریافت اطلاعات مقاله ناموفق بود.', 'error'); setEditorOpen(false); setEditingId(null); } }
    finally { if (request === editorRequest.current) setLoadingEditor(false); }
  };

  const chooseCover = (file?: File) => {
    if (!file) return;
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!supportedTypes.includes(file.type)) { show('فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.', 'error'); return; }
    if (file.size > 5 * 1024 * 1024) { show('حجم تصویر نباید بیشتر از ۵ مگابایت باشد.', 'error'); return; }
    setCoverFile(file);
    setPendingCoverUpload(null);
  };

  const save = async () => {
    if (saving || loadingEditor || uploadingCover) return;
    if (!form.title.trim() || !form.body.trim() || !form.slug.trim()) {
      show('عنوان، متن مقاله و آدرس یکتا الزامی است.', 'error'); setActiveTab(!form.slug.trim() ? 'seo' : 'article'); return;
    }
    const typeId = Number(form.contentTypeId), templateId = Number(form.contentTemplateId);
    if (!Number.isInteger(typeId) || typeId <= 0 || !Number.isInteger(templateId) || templateId <= 0) {
      show('نوع محتوا و قالب مقاله را انتخاب کنید.', 'error'); setActiveTab('article'); return;
    }
    let blocks: any[];
    try { blocks = JSON.parse(form.blocks || '[]'); if (!Array.isArray(blocks)) throw new Error(); }
    catch { show('ساختار بلوک‌ها باید یک آرایه JSON معتبر باشد.', 'error'); setActiveTab('blocks'); return; }

    const coverUrl = form.coverUrl.trim();
    const normalizedCategory = form.articleCategory.trim().replace(/\s+/g, ' ');
    const articleCategory = articleCategories.find(category =>
      category.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fa') === normalizedCategory.toLocaleLowerCase('fa'),
    ) ?? normalizedCategory;
    blocks = blocks.filter(block => !isArticleMetadata(block));
    setSaving(true);
    try {
      let finalCoverUrl = coverUrl;
      if (coverFile) {
        if (pendingCoverUpload?.file === coverFile) finalCoverUrl = pendingCoverUpload.url;
        else {
          setUploadingCover(true);
          try {
            const formData = new FormData();
            formData.append('file', coverFile);
            formData.append('purpose', 'articles');
            const uploaded = unwrapData(await api<{ imageUrl: string }>('api/ContentManager/article-cover', { method: 'POST', formData })) as { imageUrl?: unknown } | null;
            const imageUrl = typeof uploaded?.imageUrl === 'string' ? uploaded.imageUrl.trim() : '';
            if (!imageUrl) throw new Error('بارگذاری تصویر انجام شد، اما آدرس تصویر از سرور دریافت نشد. دوباره تلاش کنید.');
            finalCoverUrl = imageUrl;
            setPendingCoverUpload({ file: coverFile, url: imageUrl });
          } finally { setUploadingCover(false); }
        }
      }
      if (finalCoverUrl) blocks.push({ blockName: 'article-cover', blockContent: finalCoverUrl, orderIndex: 0 });
      if (finalCoverUrl && form.coverAlt.trim()) blocks.push({ blockName: 'article-cover-alt', blockContent: form.coverAlt.trim(), orderIndex: 1 });
      if (articleCategory) blocks.push({ blockName: 'article-category', blockContent: articleCategory, orderIndex: 0 });
      const body = {
        contentTypeId: typeId, contentTemplateId: templateId, title: form.title.trim(), body: form.body,
        blocks, seoMetadata: { pageTitle: form.pageTitle.trim() || form.title.trim(), metaDescription: form.metaDescription,
          metaKeywords: form.metaKeywords, slug: form.slug.trim(), canonicalUrl: form.canonicalUrl.trim() },
      };
      if (editingId) {
        await api(`api/ContentManager/${editingId}`, { method: 'PUT', body });
        const saved = { ...form, coverUrl: finalCoverUrl };
        setForm(saved); setSavedForm(saved); setCoverFile(null); setPendingCoverUpload(null);
        setSavedAt(formatTehranTime(new Date())); show('تغییرات مقاله ذخیره شد.');
      } else {
        await api('api/ContentManager/CreateFullContent', { method: 'POST', body });
        show('مقاله به‌صورت پیش‌نویس ایجاد شد.');
        setCoverFile(null); setPendingCoverUpload(null);
      }
      if (articleCategory) setArticleCategories((current) => Array.from(new Set([...current, articleCategory])).sort((a, b) => a.localeCompare(b, 'fa')));
      if (!editingId) { setEditorOpen(false); setForm(emptyForm); } await load();
    } catch (error: any) { show(error.message || 'ذخیره مقاله انجام نشد.', 'error'); }
    finally { setSaving(false); }
  };

  const publish = async (row: any) => {
    const id = Number(field(row, 'dynamicContentId') ?? field(row, 'id'));
    setPublishingId(id);
    try { await api(`api/ContentManager/${id}/publish`, { method: 'PATCH' }); show('مقاله منتشر شد.'); await load(); }
    catch (error: any) { show(error.message || 'انتشار مقاله ناموفق بود.', 'error'); }
    finally { setPublishingId(null); }
  };
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const removeArticle = async (id: number, title: string) => {
    if (!(await confirm({ title: 'حذف مقاله', message: `مقاله «${title}» حذف شود؟`, confirmLabel: 'حذف مقاله', danger: true }))) return;
    setDeletingId(id);
    try {
      await api(`api/ContentManager/${id}`, { method: 'DELETE' });
      show('مقاله حذف شد.');
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (error) {
      show(error instanceof Error ? error.message : 'حذف مقاله انجام نشد.', 'error');
    } finally { setDeletingId(null); }
  };
  const filteredArticles = rows;
  const selectedType = types.find((type) => String(type.id) === form.contentTypeId);
  const selectedTemplate = templates.find((template) => String(template.id) === form.contentTemplateId);
  const tabTitle = useMemo(() => editingId ? 'ویرایش مقاله' : 'مقاله جدید', [editingId]);
  return <>
    <h1 className="admin-visually-hidden">مقالات مجله</h1>
    <nav className="content-editor-tabs" aria-label="بخش‌های مقالات">
      <button type="button" aria-pressed={!showGuide} className={!showGuide ? 'active' : ''} onClick={() => setShowGuide(false)}>فهرست مقالات</button>
      <button type="button" aria-pressed={showGuide} className={showGuide ? 'active' : ''} onClick={() => setShowGuide(true)}>راهنمای ساخت و انتشار</button>
    </nav>
    {showGuide ? <ArticlePublishingGuide types={types} templates={templates} optionsError={optionsError} optionsLoading={optionsLoading} onRetry={() => void loadOptions()} /> : <>
    <nav className="article-status-tabs" role="tablist" aria-label="وضعیت مقاله‌ها">
      {[['', 'همه'], ['Draft', 'پیش‌نویس'], ['Review', 'در انتظار بازبینی'], ['Published', 'منتشرشده']].map(([value, label]) => <button key={value || 'all'} type="button" role="tab" aria-selected={status === value} className={status === value ? 'active' : ''} onClick={() => { setStatus(value); setPage(1); }}><span>{label}</span><b>{statusCounts[value || 'all'].toLocaleString('fa-IR')}</b></button>)}
    </nav>
    <div className="toolbar article-list-toolbar"><div className="searchbox"><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="جست‌وجوی عنوان، نویسنده یا نشانی" aria-label="جست‌وجوی عنوان، نویسنده یا نشانی مقاله" /></div><button className={category || sortBy!=='newest' ? 'ghost article-filter-active' : 'ghost'} type="button" onClick={()=>{setDraftCategory(category);setDraftSortBy(sortBy);setFilterOpen(true);}}>فیلتر و مرتب‌سازی{category || sortBy!=='newest' ? ' · فعال' : ''}</button><button className="ghost" type="button" onClick={load} disabled={loading}>↻ بروزرسانی</button><button className="primary" type="button" onClick={startCreate}>＋ مقاله جدید</button></div>
    <div className="article-list-summary" aria-live="polite">{total ? `${((page - 1) * 50 + 1).toLocaleString('fa-IR')} تا ${Math.min(page * 50, total).toLocaleString('fa-IR')} از ${total.toLocaleString('fa-IR')} مقاله` : '۰ مقاله'}</div>
    <div className="article-list-shell">{loading ? <div className="loading"><i/><span>دریافت مقاله‌ها…</span></div> : loadError ? <div className="error-state"><b>دریافت مقاله‌ها ناموفق بود</b><span>{loadError}</span><button onClick={()=>void load()}>تلاش مجدد</button></div> : <div className="table-wrap article-list-table-wrap"><table className="article-list-table"><thead><tr><th>مقاله</th><th>دسته‌بندی</th><th>نویسنده</th><th>آخرین تغییر</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{filteredArticles.map((row,index)=>{const id=Number(field(row,'dynamicContentId') ?? field(row,'id'));const articleStatus=String(field(row,'status') || 'Draft');const published=articleStatus==='Published';const review=['Review','PendingReview','InReview'].includes(articleStatus);const cover=field(row,'imageUrl');const slug=String(field(row,'slug') || '');const typeName=types.find((type)=>String(type.id)===String(field(row,'contentTypeId')))?.name || 'مقاله';const storeUrl=(process.env.NEXT_PUBLIC_STORE_URL || 'https://carnix.ir').replace(/\/+$/,'');return <tr key={id || index}><td><div className="article-table-identity">{cover ? <AdminImage className="article-table-thumb" src={cover.startsWith('/') ? API_BASE + cover : cover} alt="" /> : <span className="article-table-thumb article-table-thumb-empty" aria-hidden="true">م</span>}<div><b>{field(row,'title') || 'بدون عنوان'}</b><small>{typeName} · {Number(field(row,'wordCount') || 0).toLocaleString('fa-IR')} واژه</small></div></div></td><td>{field(row,'articleCategory') || typeName}</td><td>{field(row,'authorName') || '—'}</td><td>{formatTehranDate(field(row,'lastUpdatedAt') || field(row,'createdAt'))}</td><td><span className={`article-status-pill ${published?'published':review?'review':'draft'}`}>{published?'منتشرشده':review?'در انتظار بازبینی':'پیش‌نویس'}</span></td><td><div className="article-table-actions">{slug && <a href={`${storeUrl}/blog/${encodeURIComponent(slug)}`} target="_blank" rel="noopener noreferrer" aria-label={`پیش‌نمایش ${field(row,'title') || 'مقاله'}`}>پیش‌نمایش</a>}<button type="button" onClick={()=>void startEdit(row)} aria-label={`ویرایش ${field(row,'title') || 'مقاله'}`}>ویرایش</button>{!published && <button type="button" disabled={publishingId===id} onClick={()=>void publish(row)}>{publishingId===id?'در حال انتشار…':'انتشار'}</button>}<button type="button" className="delete" disabled={deletingId!==null || publishingId===id} onClick={()=>void removeArticle(id,field(row,'title')||'بدون عنوان')}>{deletingId===id?'در حال حذف…':'حذف'}</button></div></td></tr>})}</tbody></table>{!filteredArticles.length && <div className="empty article-list-empty"><b>{search ? 'مقاله‌ای با این جست‌وجو پیدا نشد.' : 'مقاله‌ای ثبت نشده است.'}</b><span>{search ? 'عنوان، نویسنده یا نشانی دیگری جست‌وجو کنید.' : 'برای شروع، مقاله جدید ایجاد کنید.'}</span></div>}</div>}</div>
    { total>50 && <div className="pagination"><button disabled={page<=1} onClick={()=>setPage((current)=>current-1)}>قبلی</button><span>صفحه {page.toLocaleString('fa-IR')} از {Math.ceil(total/50).toLocaleString('fa-IR')}</span><button disabled={page*50>=total} onClick={()=>setPage((current)=>current+1)}>بعدی</button></div>}


    </>}
    {filterOpen && <div className="modal-layer article-filter-layer" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setFilterOpen(false);}}><section className="modal article-filter-modal" role="dialog" aria-modal="true" aria-labelledby="article-filter-title"><header><div><span>مدیریت فهرست</span><h2 id="article-filter-title">فیلتر و مرتب‌سازی</h2></div><button type="button" aria-label="بستن" onClick={()=>setFilterOpen(false)}>×</button></header><label><span>دستهٔ مجله</span><select value={draftCategory} onChange={event=>setDraftCategory(event.target.value)}><option value="">همهٔ دسته‌ها</option>{articleCategories.map(value=><option key={value} value={value}>{value}</option>)}</select></label><label><span>ترتیب</span><select value={draftSortBy} onChange={event=>setDraftSortBy(event.target.value)}><option value="newest">تازه‌ترین</option><option value="oldest">قدیمی‌ترین</option><option value="title-asc">عنوان: الف تا ی</option><option value="title-desc">عنوان: ی تا الف</option></select></label><footer><button type="button" className="ghost" onClick={()=>{setDraftCategory('');setDraftSortBy('newest');}}>پاک‌کردن</button><button type="button" className="primary" onClick={()=>{setCategory(draftCategory);setSortBy(draftSortBy);setPage(1);setFilterOpen(false);}}>اعمال</button></footer></section></div>}
    {editorOpen && <div className="modal-layer content-editor-layer" onMouseDown={closeEditor}><section ref={editorDialogRef} tabIndex={-1} className="modal content-editor-modal" role="dialog" aria-modal="true" aria-labelledby="content-editor-title" onMouseDown={(event) => event.stopPropagation()}>
      <header className="content-editor-header"><div><span className="content-editor-kicker">مدیریت مجله</span><h2 id="content-editor-title">{tabTitle}</h2><p>{editingId ? 'متن، اطلاعات سئو و بلوک‌های مقاله را ویرایش کنید.' : 'مقاله به‌صورت پیش‌نویس ذخیره می‌شود و بعداً قابل انتشار است.'}</p></div><button className="content-editor-close" aria-label="بستن" onClick={closeEditor} disabled={saving}>×</button></header>
      <nav className="content-editor-tabs" aria-label="بخش‌های فرم"><button type="button" aria-pressed={activeTab === 'article'} className={activeTab === 'article' ? 'active' : ''} onClick={() => setActiveTab('article')}><span>۱</span> متن مقاله</button><button type="button" aria-pressed={activeTab === 'seo'} className={activeTab === 'seo' ? 'active' : ''} onClick={() => setActiveTab('seo')}><span>۲</span> آدرس و سئو</button><button type="button" aria-pressed={activeTab === 'blocks'} className={activeTab === 'blocks' ? 'active' : ''} onClick={() => setActiveTab('blocks')}><span>۳</span> بلوک‌های پیشرفته</button><button type="button" aria-pressed={activeTab === 'preview'} className={activeTab === 'preview' ? 'active' : ''} onClick={() => setActiveTab('preview')}>پیش‌نمایش</button><button type="button" aria-pressed={activeTab === 'guide'} className={activeTab === 'guide' ? 'active' : ''} onClick={() => setActiveTab('guide')}>راهنمای ساخت و انتشار</button></nav>
      <div className="content-editor-body" inert={saving || uploadingCover || undefined}>
        {loadingEditor ? <div className="content-editor-loading"><i/><span>در حال دریافت اطلاعات مقاله…</span></div> : <>
          {activeTab === 'guide' && <ArticlePublishingGuide types={types} templates={templates} optionsError={optionsError} optionsLoading={optionsLoading} onRetry={() => void loadOptions()} />}
          {activeTab === 'article' && <div className="content-form-panel"><div className="content-form-intro"><b>محتوا و ساختار</b><span>فیلدهای ستاره‌دار برای ذخیره الزامی هستند.</span></div><div className="content-form-grid"><label><span>عنوان مقاله <b>*</b></span><input autoFocus value={form.title} onChange={(event) => updateForm('title', event.target.value)} placeholder="عنوان روشن و توصیفی وارد کنید" /></label><CatalogDropdown label="نوع محتوا *" value={form.contentTypeId} placeholder={optionsLoading ? "در حال دریافت نوع‌ها…" : types.length ? "انتخاب نوع محتوا" : "نوعی برای انتخاب موجود نیست"} disabled={optionsLoading || !types.length} searchable options={types.map((type)=>({value:String(type.id),label:type.name + (types.filter((item)=>item.name===type.name).length>1 ? ` · ${type.id}` : '')}))} onChange={(value)=>{updateForm('contentTypeId',value);updateForm('contentTemplateId','');}} /><CatalogDropdown label="قالب مقاله *" value={form.contentTemplateId} placeholder={optionsLoading ? "در حال دریافت قالب‌ها…" : form.contentTypeId ? "انتخاب قالب" : "ابتدا نوع محتوا را انتخاب کنید"} disabled={optionsLoading || !form.contentTypeId || !templates.some((template)=>String(template.contentTypeId)===form.contentTypeId)} searchable options={templates.filter((template)=>String(template.contentTypeId)===form.contentTypeId).map((template)=>({value:String(template.id),label:template.name}))} onChange={(value)=>updateForm('contentTemplateId',value)} />{selectedType && <section className="article-choice-impact content-form-wide" aria-live="polite"><div><strong>اثر نوع محتوا: {selectedType.name}</strong><p>{selectedType.description?.trim() || 'برای این نوع، توضیح کاربردی در تنظیمات محتوا ثبت نشده است.'}</p><small>در این فرم، نوع محتوا فهرست قالب‌های قابل انتخاب را محدود می‌کند. در فهرست ادمین نام نوع کنار مقاله دیده می‌شود؛ اگر دسته‌بندی مجله را خالی بگذارید، نوع محتوا برای گروه‌بندی مقاله در مجله به کار می‌رود.</small></div>{selectedTemplate && <div><strong>اثر قالب: {selectedTemplate.name}</strong><p>قالب انتخاب‌شده همراه مقاله ذخیره می‌شود. در نسخهٔ فعلی مجله، قالب‌های ثبت‌شده ظاهر صفحهٔ مقاله را از هم جدا نمی‌کنند و همه با چیدمان عمومی مشترک نمایش داده می‌شوند.</p></div>}</section>}{form.contentTypeId && !optionsLoading && !optionsError && !templates.some((template)=>String(template.contentTypeId)===form.contentTypeId) && <small className="content-form-wide">برای این نوع محتوا قالبی تعریف نشده است. ابتدا یک قالب برای آن نوع ثبت کنید.</small>}{optionsError && <div className="content-form-wide"><span>{optionsError}</span><button type="button" className="ghost" disabled={optionsLoading} onClick={()=>void loadEditorOptions()}>{optionsLoading ? "در حال دریافت…" : "تلاش مجدد"}</button></div>}<label className="content-form-wide"><span>دسته‌بندی مجله</span><input list="article-category-options" value={form.articleCategory} maxLength={100} onChange={(event) => updateForm('articleCategory', event.target.value)} placeholder="انتخاب دستهٔ قبلی یا نوشتن دستهٔ جدید" />{categoryError && <small role="alert">{categoryError} <button type="button" className="ghost" disabled={categoriesLoading} onClick={()=>void loadArticleCategories()}>{categoriesLoading ? "در حال دریافت…" : "تلاش دوباره"}</button></small>}<datalist id="article-category-options">{articleCategories.map((category) => <option key={category} value={category}/>)}</datalist><small>{categoriesLoading ? 'در حال دریافت پیشنهادهای دسته‌بندی…' : articleCategories.length ? 'برای حفظ یکپارچگی، دسته‌های قبلی را از پیشنهادها انتخاب کنید؛ در صورت نیاز دستهٔ تازه بنویسید.' : 'با خالی گذاشتن این فیلد، دسته‌بندی بر اساس نوع محتوا نمایش داده می‌شود.'}</small></label><div className="content-form-wide"><label>تصویر شاخص مقاله<span>انتخاب عکس از دستگاه</span> <input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving || uploadingCover} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) chooseCover(file);
          }} /></label><label className="content-form-wide"><span>متن جایگزین تصویر</span><input value={form.coverAlt} maxLength={300} onChange={event=>updateForm('coverAlt',event.target.value)} placeholder="توضیح کوتاه و دقیق محتوای تصویر"/><small>این متن برای دسترس‌پذیری و توضیح تصویر در صفحهٔ مقاله استفاده می‌شود.</small></label>{coverFile && <span role="status">فایل {coverFile.name} انتخاب شد؛ هنگام ذخیرهٔ مقاله بارگذاری می‌شود.</span>}{uploadingCover && <span role="status">در حال بارگذاری…</span>}{(coverPreview || form.coverUrl) && <><AdminImage className="article-cover-preview" src={coverPreview || (form.coverUrl.startsWith('/') ? API_BASE + form.coverUrl : form.coverUrl)} alt={form.coverAlt || 'پیش‌نمایش تصویر شاخص'} /><button type="button" className="ghost" disabled={saving || uploadingCover} onClick={() => { updateForm('coverUrl', ''); updateForm('coverAlt',''); setCoverFile(null); setPendingCoverUpload(null); }}>حذف تصویر</button></>}</div><label className="content-form-wide"><span>متن مقاله <b>*</b></span><textarea className="content-body-input" value={form.body} onChange={(event) => updateForm('body', event.target.value)} placeholder="متن مقاله را بنویسید…"/><small>{form.body.length.toLocaleString('fa-IR')} نویسه</small></label></div></div>}
          {activeTab === 'seo' && <div className="content-form-panel"><div className="content-form-intro"><b>آدرس و بهینه‌سازی جست‌وجو</b><span>Slug در آدرس صفحه استفاده می‌شود و باید یکتا باشد.</span></div><div className="content-form-grid"><label><span>آدرس مقاله (Slug) <b>*</b></span><input dir="ltr" value={form.slug} onChange={(event) => updateForm('slug', event.target.value)} placeholder="example-article"/><small>فقط آدرس یکتا را وارد کنید، بدون دامنه سایت.</small></label><label><span>عنوان صفحه</span><input value={form.pageTitle} onChange={(event) => updateForm('pageTitle', event.target.value)} placeholder={form.title || 'عنوانی که در نتایج جست‌وجو نمایش داده می‌شود'}/></label><label className="content-form-wide"><span>توضیحات متا</span><textarea rows={4} maxLength={320} value={form.metaDescription} onChange={(event) => updateForm('metaDescription', event.target.value)} placeholder="خلاصه‌ای کوتاه و دقیق برای نتیجه جست‌وجو"/><small>{form.metaDescription.length.toLocaleString('fa-IR')} از ۳۲۰ نویسه</small></label><label className="content-form-wide"><span>کلیدواژه‌ها</span><input value={form.metaKeywords} onChange={(event) => updateForm('metaKeywords', event.target.value)} placeholder="آموزش خودرو، نگهداری، قطعات"/></label><label className="content-form-wide"><span>آدرس canonical</span><input dir="ltr" value={form.canonicalUrl} onChange={(event) => updateForm('canonicalUrl', event.target.value)} placeholder="https://example.com/article"/></label></div><section className="article-search-preview" aria-live="polite"><header><b>نمایش در جست‌وجو</b><small>پیش‌نمایش تقریبی نتیجهٔ جست‌وجو</small></header><span dir="ltr">{(process.env.NEXT_PUBLIC_STORE_URL || 'https://carnix.ir').replace(/\/+$/,'')}/blog/{form.slug ? encodeURIComponent(form.slug) : 'article-slug'}</span><strong>{form.pageTitle.trim() || form.title || 'عنوان مقاله'}</strong><p>{form.metaDescription.trim() || 'توضیحات متا را وارد کنید تا خلاصهٔ مقاله در اینجا نمایش داده شود.'}</p><div>{form.articleCategory || selectedType?.name || 'دسته‌بندی مقاله'} · نویسنده با حساب ذخیره‌کنندهٔ مقاله ثبت می‌شود{(coverPreview || form.coverUrl) && <span> · تصویر شاخص انتخاب شده</span>}</div></section></div>}
          {activeTab === 'blocks' && <div className="content-form-panel"><div className="content-form-intro"><b>بلوک‌های سفارشی</b><span>برای مقاله ساده این بخش را با آرایه خالی نگه دارید.</span></div><label className="content-blocks-field"><span>آرایه بلوک‌ها (JSON)</span><textarea dir="ltr" spellCheck={false} rows={16} value={form.blocks} onChange={(event) => updateForm('blocks', event.target.value)} placeholder={'[{"blockName":"section","blockContent":"...","orderIndex":0}]'}/><small>فرمت هر مورد: blockName، blockContent و orderIndex</small></label></div>}
          {activeTab === 'preview' && <article className="article-draft-preview" aria-label="پیش‌نمایش مقاله"><div className="article-draft-preview-meta"><span>{form.articleCategory || selectedType?.name || 'دسته‌بندی مقاله'} · نویسنده با حساب ذخیره‌کننده ثبت می‌شود</span><span>{editingId ? 'پیش‌نمایش تغییرات ذخیره‌نشده' : 'پیش‌نمایش پیش‌نویس'}</span></div>{(coverPreview || form.coverUrl) ? <AdminImage className="article-draft-preview-cover" src={coverPreview || (form.coverUrl.startsWith('/') ? API_BASE + form.coverUrl : form.coverUrl)} alt={form.coverAlt || (form.title ? `تصویر مقالهٔ ${form.title}` : 'تصویر شاخص مقاله')} /> : <div className="article-draft-preview-cover article-draft-preview-cover-empty">تصویر شاخصی انتخاب نشده است</div>}<h1>{form.title || 'عنوان مقاله'}</h1><p className="article-draft-preview-byline">{selectedType?.name || 'نوع محتوا'} · {form.slug ? `/blog/${form.slug}` : 'آدرس مقاله هنوز وارد نشده است'}</p>{form.metaDescription && <p className="article-draft-preview-description">{form.metaDescription}</p>}<div className="article-draft-preview-body">{form.body || 'متن مقاله پس از نوشتن در اینجا پیش‌نمایش می‌شود.'}</div></article>}
        </>}
      </div>
      <footer className="content-editor-footer"><span aria-live="polite">{isDirty ? 'تغییرات ذخیره نشده‌اند.' : savedAt ? `آخرین ذخیره موفق: ${savedAt}` : editingId ? 'ذخیره، مقاله را در وضعیت فعلی نگه می‌دارد.' : 'مقاله پس از ایجاد به‌صورت پیش‌نویس باقی می‌ماند.'}</span><div><button className="ghost" onClick={closeEditor} disabled={saving}>انصراف</button><button className="primary" onClick={() => void save()} disabled={saving || loadingEditor || uploadingCover}>{saving ? 'در حال ذخیره…' : editingId ? 'ذخیره و ادامه ویرایش' : 'ایجاد پیش‌نویس'}</button></div></footer>
    </section></div>}
  </>;
}
// Test
