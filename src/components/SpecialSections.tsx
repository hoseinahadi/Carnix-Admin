'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageCircle, RotateCcw, Search, Send, ShieldCheck, Star, Trash2, UserRound } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { ProductReferenceField } from './ProductReferenceField';

type Action = { projectActionId: number; actionName: string; httpMethod: string; route: string; description?: string; isSensitive?: boolean; isAccess: boolean };
type Controller = { projectControllerId: number; controllerName: string; moduleName?: string; areaName?: string; baseRoute?: string; actions: Action[] };
const pick = (row: any, ...keys: string[]) => {
  for (const key of keys) {
    const actual = Object.keys(row ?? {}).find((name) => name.toLowerCase() === key.toLowerCase());
    if (actual && row[actual] !== undefined) return row[actual];
  }
  return undefined;
};

export function Permissions() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [roles, setRoles] = useState<any[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState('');
  const [roleId, setRoleId] = useState('');
  const [tree, setTree] = useState<Controller[]>([]);
  const [loading, setLoading] = useState(false);
  const [treeError, setTreeError] = useState('');
  const [treeLoaded, setTreeLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);
  useAdminUnsavedChanges('permissions-editor', dirty, 'ویرایش دسترسی‌ها');
  const loadSequence = useRef(0);

  const loadRoles = useCallback(async () => {
    setRolesLoading(true);
    setRolesError('');
    try {
      const response = await api('api/Roles/GetAll');
      setRoles(unwrapList(response));
    } catch (cause: any) {
      setRolesError(cause?.message || 'دریافت نقش‌ها ناموفق بود.');
    } finally {
      setRolesLoading(false);
    }
  }, []);

  useEffect(() => { void loadRoles(); }, [loadRoles]);

  useEffect(() => {
    const preventExit = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', preventExit);
    return () => window.removeEventListener('beforeunload', preventExit);
  }, [dirty]);

  const load = async (selectedRole = roleId) => {
    if (!selectedRole) return;
    const request = ++loadSequence.current;
    setLoading(true);
    setTreeError('');
    setTreeLoaded(false);
    setTree([]);
    try {
      const response = await api(`api/Permissions/GetProjectStructure/${selectedRole}`);
      if (request !== loadSequence.current) return;
      const controllers = unwrapList(response) as Controller[];
      setTree(controllers.map((controller) => ({
        ...controller,
        actions: Array.from(new Map((controller.actions ?? []).map((action) => [action.projectActionId, action])).values()),
      })));
      setTreeLoaded(true);
      setDirty(false);
    } catch (cause: any) {
      if (request === loadSequence.current) setTreeError(cause?.message || 'دریافت دسترسی‌های نقش ناموفق بود.');
    }
    finally { if (request === loadSequence.current) setLoading(false); }
  };

  const changeAction = async (actionId: number, allowed: boolean) => {
    const action = tree.flatMap((controller) => controller.actions).find((item) => item.projectActionId === actionId);
    if (!action) return;
    if (allowed && action.isSensitive && !(await confirm({
      title: 'فعال‌کردن دسترسی حساس',
      message: `عملیات «${action.description || action.actionName}» برای نقش «${selectedRoleName ?? 'انتخاب‌شده'}» فعال می‌شود. این عملیات می‌تواند تغییر مهم یا حذف داده انجام دهد. ادامه می‌دهید؟`,
      confirmLabel: 'فعال‌کردن دسترسی',
      danger: true,
    }))) return;
    setTree((current) => current.map((controller) => ({ ...controller, actions: controller.actions.map((action) => action.projectActionId === actionId ? { ...action, isAccess: allowed } : action) })));
    setDirty(true);
  };
  const changeController = async (controllerId: number, allowed: boolean) => {
    const controller = tree.find((item) => item.projectControllerId === controllerId);
    const sensitiveActions = allowed ? controller?.actions.filter((action) => action.isSensitive && !action.isAccess) ?? [] : [];
    if (sensitiveActions.length && !(await confirm({
      title: 'فعال‌کردن دسترسی‌های حساس',
      message: `با دسترسی کامل به «${controller?.controllerName ?? 'این بخش'}»، ${sensitiveActions.length.toLocaleString('fa-IR')} عملیات حساس برای نقش «${selectedRoleName ?? 'انتخاب‌شده'}» فعال می‌شود. ادامه می‌دهید؟`,
      confirmLabel: 'فعال‌کردن دسترسی کامل',
      danger: true,
    }))) return;
    setTree((current) => current.map((controller) => controller.projectControllerId === controllerId ? { ...controller, actions: controller.actions.map((action) => ({ ...action, isAccess: allowed })) } : controller));
    setDirty(true);
  };
  const changeVisible = async (allowed: boolean) => {
    if (busy || loading) return;
    const visibleIds = new Set(filtered.flatMap((controller) => controller.actions.map((action) => action.projectActionId)));
    const sensitiveActions = allowed ? visibleActions.filter((action) => action.isSensitive && !action.isAccess) : [];
    if (sensitiveActions.length && !(await confirm({
      title: 'فعال‌کردن دسترسی‌های حساس',
      message: `از بین نتایج فعلی، ${sensitiveActions.length.toLocaleString('fa-IR')} عملیات حساس برای نقش «${selectedRoleName ?? 'انتخاب‌شده'}» فعال می‌شود. ادامه می‌دهید؟`,
      confirmLabel: 'فعال‌کردن نتایج',
      danger: true,
    }))) return;
    setTree((current) => current.map((controller) => ({
      ...controller,
      actions: controller.actions.map((action) => visibleIds.has(action.projectActionId) ? { ...action, isAccess: allowed } : action),
    })));
    setDirty(true);
  };
  const selectRole = async (nextRoleId: string) => {
    if (busy) return;
    if (dirty && !(await confirm({ title: 'تغییر نقش', message: 'تغییرات این نقش هنوز ذخیره نشده است. بدون ذخیره نقش را عوض می‌کنید؟', confirmLabel: 'تغییر نقش', danger: true }))) return;
    loadSequence.current++;
    setLoading(false);
    setRoleId(nextRoleId);
    setTree([]);
    setTreeError('');
    setTreeLoaded(false);
    setQuery('');
    setDirty(false);
    if (nextRoleId) void load(nextRoleId);
  };
  const save = async () => {
    if (!roleId) return;
    setBusy(true);
    try {
      const permissions = tree.flatMap((controller) => controller.actions.map((action) => ({ projectActionId: action.projectActionId, isAccess: action.isAccess })));
      await api('api/Permissions/UpdateRolePermissions', { method: 'POST', body: { roleId: Number(roleId), permissions } });
      show('دسترسی‌های نقش ذخیره شد.');
      setDirty(false);
    } catch (cause: any) { show(cause.message, 'error'); }
    finally { setBusy(false); }
  };
  const rescan = async () => {
    if (busy || loading) return;
    if (dirty && !(await confirm({ title: 'همگام‌سازی دسترسی‌ها', message: 'تغییرهای دسترسی هنوز ذخیره نشده‌اند. همگام‌سازی ساختار آن‌ها را کنار می‌گذارد. ادامه می‌دهید؟', confirmLabel: 'همگام‌سازی', danger: true }))) return;
    setBusy(true);
    try { await api('api/Permissions/RescanSystemActions', { method: 'POST' }); show('ساختار Actionها همگام شد.'); await load(); }
    catch (cause: any) { show(cause.message, 'error'); }
    finally { setBusy(false); }
  };
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return tree.map((controller) => ({ ...controller, actions: controller.actions.filter((action) => !term || `${controller.controllerName} ${controller.moduleName ?? ''} ${action.actionName} ${action.route} ${action.description ?? ''}`.toLocaleLowerCase().includes(term)) })).filter((controller) => controller.actions.length);
  }, [tree, query]);
  const allActions = useMemo(() => tree.flatMap((controller) => controller.actions), [tree]);
  const activeCount = useMemo(() => allActions.filter((action) => action.isAccess).length, [allActions]);
  const visibleActions = useMemo(() => filtered.flatMap((controller) => controller.actions), [filtered]);
  const visibleActiveCount = useMemo(() => visibleActions.filter((action) => action.isAccess).length, [visibleActions]);
  const selectedRole = roles.find((role) => String(pick(role, 'roleId', 'id')) === roleId);
  const selectedRoleName = selectedRole ? pick(selectedRole, 'displayName', 'roleName', 'name', 'title') : null;

  return <>
    <div className="page-head"><div><div className="eyebrow">کاربران و دسترسی</div><h1>سطوح دسترسی</h1><p>نقش را انتخاب کنید؛ دسترسی‌ها خودکار دریافت می‌شوند و می‌توانید یک بخش یا نتایج جست‌وجو را یکجا تغییر دهید.</p></div><button className="ghost permission-rescan" type="button" disabled={busy || loading} onClick={() => void rescan()}><RotateCcw size={16}/>همگام‌سازی ساختار</button></div>
    <section className="card permission-role-bar">
      <label><span>نقش موردنظر</span><select value={roleId} onChange={(event) => selectRole(event.target.value)}><option value="">یک نقش انتخاب کنید</option>{roles.map((role, index) => <option key={pick(role, 'roleId', 'id') ?? index} value={pick(role, 'roleId', 'id')}>{pick(role, 'displayName', 'roleName', 'name', 'title') ?? `نقش ${index + 1}`}</option>)}</select></label>
      <div className="permission-role-summary"><ShieldCheck size={22}/><div><b>{selectedRoleName ?? 'هنوز نقشی انتخاب نشده'}</b><span>{tree.length ? `${activeCount.toLocaleString('fa-IR')} دسترسی فعال از ${allActions.length.toLocaleString('fa-IR')}` : 'برای شروع، نقش را انتخاب کنید'}</span></div></div>
      {dirty && <div className="permission-unsaved"><AlertTriangle size={17}/><span>تغییرات ذخیره‌نشده دارید</span></div>}
      {tree.length > 0 && <button className="primary permission-save" type="button" disabled={!dirty || busy || loading} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره دسترسی‌ها'}</button>}
    </section>
    {rolesLoading && <div className="loading card" role="status"><i/><span>در حال دریافت فهرست نقش‌ها…</span></div>}
    {!rolesLoading && rolesError && <div className="error-state card" role="alert"><b>دریافت نقش‌ها ناموفق بود</b><span>{rolesError}</span><button type="button" className="ghost" onClick={() => void loadRoles()}>تلاش مجدد</button></div>}
    {tree.length > 0 && <div className="permission-tools"><div className="searchbox"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی نام بخش، عملیات یا مسیر API" aria-label="جست‌وجوی مجوزها"/></div><div className="permission-visible-summary"><CheckCircle2 size={16}/><span>{visibleActiveCount.toLocaleString('fa-IR')} فعال از {visibleActions.length.toLocaleString('fa-IR')} نتیجه</span></div><div className="permission-bulk"><button type="button" onClick={() => changeVisible(true)} disabled={busy || loading || !visibleActions.length || visibleActiveCount === visibleActions.length}>فعال‌کردن نتایج</button><button type="button" onClick={() => changeVisible(false)} disabled={busy || loading || !visibleActiveCount}>غیرفعال‌کردن نتایج</button></div></div>}
    {loading ? <div className="loading card"><i/><span>در حال دریافت دسترسی‌های نقش…</span></div> : treeError ? <div className="error-state card" role="alert"><b>دریافت دسترسی‌ها ناموفق بود</b><span>{treeError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : tree.length === 0 ? <div className="empty card"><ShieldCheck size={32}/><b>{roleId && treeLoaded ? 'برای این نقش دسترسی‌ای ثبت نشده است' : 'مدیریت دسترسی از انتخاب نقش شروع می‌شود'}</b><span>{roleId && treeLoaded ? 'برای افزودن عملیات جدید، ساختار سیستم را همگام‌سازی کنید.' : 'نقش را انتخاب کنید؛ دسترسی‌ها خودکار بارگذاری می‌شوند.'}</span></div> : <div className="permission-controller-list">{filtered.map((controller) => { const active = controller.actions.filter((action) => action.isAccess).length; return <section className="card permission-controller" key={controller.projectControllerId}><header><div><b>{controller.controllerName}</b><span>{controller.moduleName ?? controller.areaName ?? 'عمومی'}</span><small>{active.toLocaleString('fa-IR')} فعال از {controller.actions.length.toLocaleString('fa-IR')}</small></div><label className="permission-switch"><input type="checkbox" disabled={busy || loading} checked={controller.actions.length > 0 && active === controller.actions.length} onChange={(event) => changeController(controller.projectControllerId, event.target.checked)}/><i/><span>دسترسی کامل بخش</span></label></header><div className="permission-action-list">{controller.actions.map((action) => { const title = String(action.description || action.actionName); const hasDistinctActionName = !!action.description && action.description.trim().toLocaleLowerCase() !== action.actionName.trim().toLocaleLowerCase(); return <label className={`permission-action ${action.isAccess ? 'allowed' : ''}`} key={action.projectActionId}><input type="checkbox" disabled={busy || loading} checked={!!action.isAccess} onChange={(event) => changeAction(action.projectActionId, event.target.checked)}/><span><b>{title}</b>{hasDistinctActionName && <small>{action.actionName}</small>}<span className="permission-action-meta"><em>{action.httpMethod}</em><details><summary>جزئیات API</summary><code dir="ltr">{action.route}</code></details></span></span>{action.isSensitive && <em className="permission-sensitive">حساس</em>}</label>; })}</div></section>; })}{filtered.length === 0 && <div className="empty card small">هیچ دسترسی‌ای با این عبارت پیدا نشد.</div>}</div>}
  </>;
}

export function Reviews() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [productId, setProductId] = useState<number | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [reviewPage, setReviewPage] = useState(1);
  const [questionPage, setQuestionPage] = useState(1);
  const [reviewTotal, setReviewTotal] = useState(0);
  const [questionTotal, setQuestionTotal] = useState(0);
  const [reviewStatus, setReviewStatus] = useState('All');
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [answerBusy, setAnswerBusy] = useState(false);
  const [moderatingId, setModeratingId] = useState<number | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<number | null>(null);
  const [deletingQuestionId, setDeletingQuestionId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [questionError, setQuestionError] = useState('');
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    if (!productId) return;
    const request = ++loadSequence.current;
    setLoading(true); setHasLoaded(true);
    setLoadError('');
    setReviewError('');
    setQuestionError('');
    try {
      const [reviewResult, questionResult] = await Promise.allSettled([
        api(`api/ProductReview/admin/product/${productId}`, { query: { page: reviewPage, pageSize: 20, status: reviewStatus } }),
        api(`api/ProductQuestion/product/${productId}`, { query: { page: questionPage, pageSize: 20 } }),
      ]);
      if (request !== loadSequence.current) return;
      if (reviewResult.status === 'fulfilled') {
        const reviewResponse = reviewResult.value;
        const reviewData = pick(reviewResponse, 'data') ?? reviewResponse;
        const reviewRows = pick(reviewData, 'reviews');
        setReviews(Array.isArray(reviewRows) ? reviewRows : unwrapList(reviewResponse));
        setReviewTotal(Number(pick(reviewData, 'totalCount') ?? 0));
      } else {
        setReviews([]); setReviewTotal(0);
        setReviewError(reviewResult.reason instanceof Error ? reviewResult.reason.message : 'دریافت نظرهای محصول ناموفق بود.');
      }
      if (questionResult.status === 'fulfilled') {
        const questionResponse = questionResult.value;
        const questionData = pick(questionResponse, 'data') ?? questionResponse;
        const questionRows = pick(questionData, 'questions');
        setQuestions(Array.isArray(questionRows) ? questionRows : unwrapList(questionResponse));
        setQuestionTotal(Number(pick(questionData, 'totalCount') ?? 0));
      } else {
        setQuestions([]); setQuestionTotal(0);
        setQuestionError(questionResult.reason instanceof Error ? questionResult.reason.message : 'دریافت پرسش‌های محصول ناموفق بود.');
      }
    } catch (cause: any) { if (request === loadSequence.current) setLoadError(cause.message || 'دریافت بازخورد انجام نشد.'); }
    finally { if (request === loadSequence.current) setLoading(false); }
  }, [productId, reviewPage, questionPage, reviewStatus, show]);
  useEffect(() => { if (productId) void load(); else { loadSequence.current++; setReviews([]); setQuestions([]); setReviewError(''); setQuestionError(''); setLoading(false); } return () => { loadSequence.current++; }; }, [load, productId]);
  const sendAnswer = async () => {
    if (!answeringId || !answer.trim() || answerBusy) return;
    setAnswerBusy(true);
    try {
      await api(`api/ProductQuestion/answer/${answeringId}`, { method: 'POST', body: { answerText: answer.trim() } });
      show('پاسخ پرسش ثبت شد.');
      setAnswer(''); setAnsweringId(null);
      await load();
    } catch (cause: any) { show(cause.message || 'ثبت پاسخ انجام نشد.', 'error'); }
    finally { setAnswerBusy(false); }
  };
  const moderateReview = async (id: number, status: 'Approved' | 'Rejected' | 'Pending') => {
    setModeratingId(id);
    try {
      await api(`api/ProductReview/admin/${id}/moderation`, { method: 'PATCH', body: { status } });
      show(status === 'Approved' ? 'نظر تأیید شد.' : status === 'Rejected' ? 'نظر رد شد.' : 'نظر به حالت بررسی بازگشت.');
      await load();
    } catch (cause: any) { show(cause.message || 'تغییر وضعیت نظر انجام نشد.', 'error'); }
    finally { setModeratingId(null); }
  };
  const deleteReview = async (id: number) => {
    if (!id || deletingReviewId !== null) return;
    setDeletingReviewId(id);
    try {
      if (!(await confirm({ title: 'حذف نظر', message: 'این نظر از فهرست مدیریت و نمایش فروشگاه حذف شود؟', confirmLabel: 'حذف نظر', danger: true }))) return;
      await api(`api/ProductReview/admin/${id}`, { method: 'DELETE' });
      show('نظر حذف شد.');
      if (reviews.length === 1 && reviewPage > 1) setReviewPage(current => current - 1);
      else await load();
    } catch (cause: any) { show(cause.message || 'حذف نظر انجام نشد.', 'error'); }
    finally { setDeletingReviewId(null); }
  };
  const deleteQuestion = async (id: number) => {
    if (!id || deletingQuestionId !== null) return;
    setDeletingQuestionId(id);
    try {
      if (!(await confirm({ title: 'حذف پرسش', message: 'این پرسش از فهرست مدیریت و نمایش فروشگاه حذف شود؟', confirmLabel: 'حذف پرسش', danger: true }))) return;
      await api(`api/ProductQuestion/admin/${id}`, { method: 'DELETE' });
      show('پرسش حذف شد.');
      if (questions.length === 1 && questionPage > 1) setQuestionPage(current => current - 1);
      else await load();
    } catch (cause: any) { show(cause.message || 'حذف پرسش انجام نشد.', 'error'); }
    finally { setDeletingQuestionId(null); }
  };
  const formatDate = (value: unknown) => value ? new Date(String(value)).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const pager = (total: number, page: number, onPage: (value: number) => void) => total > 20 ? <div className="pagination"><button type="button" disabled={page <= 1 || loading} onClick={() => onPage(page - 1)}>قبلی</button><span>صفحه {page.toLocaleString('fa-IR')} از {Math.ceil(total / 20).toLocaleString('fa-IR')}</span><button type="button" disabled={page * 20 >= total || loading} onClick={() => onPage(page + 1)}>بعدی</button></div> : null;
  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا</div><h1>نظرات و پرسش‌ها</h1><p>محصول را با نام یا کد جست‌وجو کنید؛ نظرها را بخوانید و بدون ترک صفحه به پرسش مشتری پاسخ دهید.</p></div></div>
    <div className="card permissions-head"><label><span>محصول</span><ProductReferenceField value={productId} required onChange={(value) => { setProductId(value); setReviewPage(1); setQuestionPage(1); }}/></label><label><span>وضعیت نظر</span><select value={reviewStatus} onChange={(event) => { setReviewStatus(event.target.value); setReviewPage(1); }}><option value="All">همه وضعیت‌ها</option><option value="Pending">در انتظار بررسی</option><option value="Approved">تأییدشده</option><option value="Rejected">ردشده</option></select></label><button className="primary" type="button" onClick={() => void load()} disabled={!productId || loading}>{loading ? 'دریافت...' : 'نمایش بازخورد'}</button></div>
    {loading ? <div className="loading card"><i/><span>در حال دریافت بازخورد محصول...</span></div> : loadError ? <div className="error-state card" role="alert"><b>دریافت بازخورد ناموفق بود</b><span>{loadError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : <>
      {reviewError && <div className="error-state card" role="alert"><b>دریافت نظرهای محصول ناموفق بود</b><span>{reviewError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش دوباره</button></div>}
      {questionError && <div className="error-state card" role="alert"><b>دریافت پرسش‌های محصول ناموفق بود</b><span>{questionError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش دوباره</button></div>}
      <div className="feedback-layout">
      <section className="card feedback-panel"><header><div><Star size={18}/><span><b>نظرات کاربران</b><small>بررسی و انتشار نظرهای مشتریان</small></span></div><strong>{reviewTotal.toLocaleString('fa-IR')}</strong></header><div className="feedback-list">{reviews.length ? reviews.map((item, index) => { const id = Number(pick(item, 'productReviewId', 'reviewId')); const status = String(pick(item, 'reviewStatus') || 'Pending'); return <article className="feedback-card" key={id || index}><div className="feedback-meta"><span><UserRound size={15}/><b>{pick(item, 'userName', 'title') ?? `کاربر ${index + 1}`}</b></span><time>{formatDate(pick(item, 'createdAt'))}</time></div><span className={`badge ${status === 'Approved' ? 'ok' : status === 'Rejected' ? 'danger' : 'info'}`}>{status === 'Approved' ? 'تأییدشده' : status === 'Rejected' ? 'ردشده' : 'در انتظار بررسی'}</span>{Number(pick(item, 'rating')) > 0 && <div className="feedback-rating" aria-label={`امتیاز ${pick(item, 'rating')} از ۵`}>{Array.from({ length: 5 }, (_, star) => <Star size={14} key={star} fill={star < Number(pick(item, 'rating')) ? 'currentColor' : 'none'}/>)}</div>}<p>{pick(item, 'content', 'comment', 'reviewText', 'text') ?? 'متن نظری ثبت نشده است.'}</p>{Number(pick(item, 'reportCount')) > 0 && <small>گزارش تخلف: {Number(pick(item, 'reportCount')).toLocaleString('fa-IR')}</small>}<div className="question-answer-button-row"><button type="button" className="primary" disabled={moderatingId === id || status === 'Approved' || deletingReviewId !== null} onClick={() => void moderateReview(id, 'Approved')}>{moderatingId === id ? 'در حال ذخیره…' : 'تأیید و نمایش'}</button><button type="button" className="ghost" disabled={moderatingId === id || status === 'Rejected' || deletingReviewId !== null} onClick={() => void moderateReview(id, 'Rejected')}>رد نظر</button><button type="button" className="ghost" disabled={deletingReviewId !== null || moderatingId === id} onClick={() => void deleteReview(id)}><Trash2 size={15}/>{deletingReviewId === id ? 'در حال حذف…' : 'حذف نظر'}</button></div></article>; }) : <div className="empty small">{hasLoaded ? 'نظری در این وضعیت وجود ندارد.' : 'ابتدا محصول را انتخاب کنید.'}</div>}</div>{pager(reviewTotal, reviewPage, setReviewPage)}</section>
      <section className="card feedback-panel"><header><div><MessageCircle size={18}/><span><b>پرسش و پاسخ</b><small>پاسخ‌گویی مستقیم به مشتری</small></span></div><strong>{questionTotal.toLocaleString('fa-IR')}</strong></header><div className="feedback-list">{questions.length ? questions.map((item, index) => { const id = Number(pick(item, 'productQuestionId', 'questionId')); const answers = Array.isArray(pick(item, 'answers')) ? pick(item, 'answers') : []; return <article className="feedback-card question-card" key={id || index}><div className="feedback-meta"><span><UserRound size={15}/><b>{pick(item, 'userName') ?? `کاربر ${index + 1}`}</b></span><time>{formatDate(pick(item, 'createdAt'))}</time></div><p>{pick(item, 'questionText', 'question', 'text') ?? 'متن پرسش ثبت نشده است.'}</p>{answers.length > 0 && <div className="answer-list">{answers.map((row: any, answerIndex: number) => <div key={pick(row, 'questionAnswerId') ?? answerIndex}><b>{pick(row, 'isAdminReply') ? 'پشتیبانی' : pick(row, 'userName') || 'پاسخ'}</b><p>{pick(row, 'answerText')}</p></div>)}</div>}<div className="question-answer-button-row">{answeringId === id ? <div className="answer-editor"><textarea rows={4} value={answer} onChange={event => setAnswer(event.target.value)} placeholder="پاسخ روشن و کامل برای مشتری بنویسید…"/><div><button type="button" className="ghost" disabled={answerBusy} onClick={() => { setAnsweringId(null); setAnswer(''); }}>انصراف</button><button type="button" className="primary" disabled={!answer.trim() || answerBusy} onClick={() => void sendAnswer()}><Send size={15}/>{answerBusy ? 'در حال ارسال…' : 'ثبت پاسخ'}</button></div></div> : <button type="button" className="question-answer-button" onClick={() => { setAnsweringId(id); setAnswer(''); }}><MessageCircle size={15}/>پاسخ به پرسش</button>}<button type="button" className="ghost" disabled={deletingQuestionId !== null || answerBusy} onClick={() => void deleteQuestion(id)}><Trash2 size={15}/>{deletingQuestionId === id ? 'در حال حذف…' : 'حذف پرسش'}</button></div></article>; }) : <div className="empty small">{hasLoaded ? 'برای این محصول پرسشی ثبت نشده است.' : 'ابتدا محصول را انتخاب کنید.'}</div>}</div>{pager(questionTotal, questionPage, setQuestionPage)}</section>
      </div>
    </>}
  </>;
}
// Test
