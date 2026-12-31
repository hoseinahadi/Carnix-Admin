'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { ReviewsWorkspace } from './ReviewsWorkspace';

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
  const searchParams = useSearchParams();
  const requestedRoleId = searchParams.get('roleId') ?? '';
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
  const [reviewOpen, setReviewOpen] = useState(false);
  const baseline = useRef<Map<number, boolean>>(new Map());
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

  const hasChanges = (nextTree: Controller[]) => nextTree.some(controller => controller.actions.some(action => baseline.current.has(action.projectActionId) && baseline.current.get(action.projectActionId) !== !!action.isAccess));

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
      const normalizedControllers = controllers.map((controller) => ({
        ...controller,
        actions: Array.from(new Map((controller.actions ?? []).map((action) => [action.projectActionId, action])).values()),
      }));
      setTree(normalizedControllers);
      baseline.current = new Map(normalizedControllers.flatMap(controller => controller.actions.map(action => [action.projectActionId, !!action.isAccess] as const)));
      setTreeLoaded(true);
      setDirty(false);
    } catch (cause: any) {
      if (request === loadSequence.current) setTreeError(cause?.message || 'دریافت دسترسی‌های نقش ناموفق بود.');
    }
    finally { if (request === loadSequence.current) setLoading(false); }
  };

  useEffect(() => {
    if (!requestedRoleId || rolesLoading || roleId || !roles.length) return;
    const exists = roles.some(role => String(pick(role, 'roleId', 'id')) === requestedRoleId);
    if (!exists) return;
    setRoleId(requestedRoleId);
    void load(requestedRoleId);
  }, [requestedRoleId, rolesLoading, roles, roleId]);

  const changeAction = async (actionId: number, allowed: boolean) => {
    const action = tree.flatMap((controller) => controller.actions).find((item) => item.projectActionId === actionId);
    if (!action) return;
    if (allowed && action.isSensitive && !(await confirm({
      title: 'فعال‌کردن دسترسی حساس',
      message: `عملیات «${action.description || action.actionName}» برای نقش «${selectedRoleName ?? 'انتخاب‌شده'}» فعال می‌شود. این عملیات می‌تواند تغییر مهم یا حذف داده انجام دهد. ادامه می‌دهید؟`,
      confirmLabel: 'فعال‌کردن دسترسی',
      danger: true,
    }))) return;
    const nextTree = tree.map((controller) => ({ ...controller, actions: controller.actions.map((action) => action.projectActionId === actionId ? { ...action, isAccess: allowed } : action) }));
    setTree(nextTree);
    setDirty(hasChanges(nextTree));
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
    const nextTree = tree.map((item) => item.projectControllerId === controllerId ? { ...item, actions: item.actions.map((action) => ({ ...action, isAccess: allowed })) } : item);
    setTree(nextTree);
    setDirty(hasChanges(nextTree));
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
    const nextTree = tree.map((controller) => ({
      ...controller,
      actions: controller.actions.map((action) => visibleIds.has(action.projectActionId) ? { ...action, isAccess: allowed } : action),
    }));
    setTree(nextTree);
    setDirty(hasChanges(nextTree));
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
      baseline.current = new Map(tree.flatMap(controller => controller.actions.map(action => [action.projectActionId, !!action.isAccess] as const)));
      setDirty(false);
      setReviewOpen(false);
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
  const changedActions = useMemo(() => tree.flatMap(controller => controller.actions
    .filter(action => baseline.current.has(action.projectActionId) && baseline.current.get(action.projectActionId) !== !!action.isAccess)
    .map(action => ({ controllerName: controller.controllerName, action }))), [tree]);
  const sensitiveChangeCount = changedActions.filter(item => item.action.isSensitive && item.action.isAccess).length;
  const selectedRole = roles.find((role) => String(pick(role, 'roleId', 'id')) === roleId);
  const selectedRoleName = selectedRole ? pick(selectedRole, 'displayName', 'roleName', 'name', 'title') : null;

  return <>
    <div className="page-head"><div><div className="eyebrow">کاربران و دسترسی</div><h1>تنظیم دسترسی‌ها</h1><p>نقش را انتخاب کنید؛ مجوزهای هر بخش را مرور کنید و سپس تغییرها را ذخیره کنید.</p></div><button className="ghost permission-rescan" type="button" disabled={busy || loading} onClick={() => void rescan()}><RotateCcw size={16}/>همگام‌سازی ساختار</button></div>
    <section className="card permission-role-bar">
      <label><span>نقش موردنظر</span><select value={roleId} onChange={(event) => selectRole(event.target.value)}><option value="">یک نقش انتخاب کنید</option>{roles.map((role, index) => <option key={pick(role, 'roleId', 'id') ?? index} value={pick(role, 'roleId', 'id')}>{pick(role, 'displayName', 'roleName', 'name', 'title') ?? `نقش ${index + 1}`}</option>)}</select></label>
      <div className="permission-role-summary"><ShieldCheck size={22}/><div><b>{selectedRoleName ?? 'هنوز نقشی انتخاب نشده'}</b><span>{tree.length ? `${activeCount.toLocaleString('fa-IR')} دسترسی فعال از ${allActions.length.toLocaleString('fa-IR')}` : 'برای شروع، نقش را انتخاب کنید'}</span></div></div>
      {dirty && <div className="permission-unsaved"><AlertTriangle size={17}/><span>{changedActions.length.toLocaleString('fa-IR')} تغییر ذخیره‌نشده{changedActions.length === 1 ? '' : ' دارید'}{sensitiveChangeCount > 0 ? ` · ${sensitiveChangeCount.toLocaleString('fa-IR')} مورد حساس` : ''}</span><button type="button" onClick={() => setReviewOpen(true)}>مرور تغییرات</button></div>}
      {tree.length > 0 && <button className="primary permission-save" type="button" disabled={!dirty || busy || loading} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره دسترسی‌ها'}</button>}
    </section>
    {rolesLoading && <div className="loading card" role="status"><i/><span>در حال دریافت فهرست نقش‌ها…</span></div>}
    {!rolesLoading && rolesError && <div className="error-state card" role="alert"><b>دریافت نقش‌ها ناموفق بود</b><span>{rolesError}</span><button type="button" className="ghost" onClick={() => void loadRoles()}>تلاش مجدد</button></div>}
    {tree.length > 0 && <div className="permission-tools"><div className="searchbox"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی نام بخش، عملیات یا مسیر API" aria-label="جست‌وجوی مجوزها"/></div><div className="permission-visible-summary"><CheckCircle2 size={16}/><span>{visibleActiveCount.toLocaleString('fa-IR')} فعال از {visibleActions.length.toLocaleString('fa-IR')} نتیجه</span></div><div className="permission-bulk"><button type="button" onClick={() => changeVisible(true)} disabled={busy || loading || !visibleActions.length || visibleActiveCount === visibleActions.length}>فعال‌کردن نتایج</button><button type="button" onClick={() => changeVisible(false)} disabled={busy || loading || !visibleActiveCount}>غیرفعال‌کردن نتایج</button></div></div>}
    {loading ? <div className="loading card"><i/><span>در حال دریافت دسترسی‌های نقش…</span></div> : treeError ? <div className="error-state card" role="alert"><b>دریافت دسترسی‌ها ناموفق بود</b><span>{treeError}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : tree.length === 0 ? <div className="empty card"><ShieldCheck size={32}/><b>{roleId && treeLoaded ? 'برای این نقش دسترسی‌ای ثبت نشده است' : 'مدیریت دسترسی از انتخاب نقش شروع می‌شود'}</b><span>{roleId && treeLoaded ? 'برای افزودن عملیات جدید، ساختار سیستم را همگام‌سازی کنید.' : 'نقش را انتخاب کنید؛ دسترسی‌ها خودکار بارگذاری می‌شوند.'}</span></div> : <div className="permission-controller-list">{filtered.map((controller) => { const active = controller.actions.filter((action) => action.isAccess).length; return <section className="card permission-controller" key={controller.projectControllerId}><header><div><b>{controller.controllerName}</b><span>{controller.moduleName ?? controller.areaName ?? 'عمومی'}</span><small>{active.toLocaleString('fa-IR')} فعال از {controller.actions.length.toLocaleString('fa-IR')}</small></div><label className="permission-switch"><input type="checkbox" disabled={busy || loading} checked={controller.actions.length > 0 && active === controller.actions.length} onChange={(event) => changeController(controller.projectControllerId, event.target.checked)}/><i/><span>دسترسی کامل بخش</span></label></header><div className="permission-action-list">{controller.actions.map((action) => { const title = String(action.description || action.actionName); const apiInfo = `${action.actionName} · ${action.httpMethod} ${action.route}`; return <label className={`permission-action ${action.isAccess ? 'allowed' : ''}`} key={action.projectActionId} title={apiInfo} aria-label={`${title}. ${apiInfo}${action.isSensitive ? ' · حساس' : ''}`}><input type="checkbox" disabled={busy || loading} checked={!!action.isAccess} onChange={(event) => changeAction(action.projectActionId, event.target.checked)}/><i aria-hidden="true"/><span><b>{title}</b></span>{action.isSensitive && <em className="permission-sensitive">حساس</em>}</label>; })}</div></section>; })}{filtered.length === 0 && <div className="empty card small">هیچ دسترسی‌ای با این عبارت پیدا نشد.</div>}</div>}
    {reviewOpen && <div className="permission-review-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setReviewOpen(false); }}><section className="permission-review card" role="dialog" aria-modal="true" aria-labelledby="permission-review-title"><header><div><h2 id="permission-review-title">مرور تغییرهای دسترسی</h2><p>{selectedRoleName} · {changedActions.length.toLocaleString('fa-IR')} تغییر{ sensitiveChangeCount ? ` · ${sensitiveChangeCount.toLocaleString('fa-IR')} مجوز حساس برای فعال‌سازی` : ''}</p></div><button type="button" aria-label="بستن" disabled={busy} onClick={() => setReviewOpen(false)}>×</button></header><div className="permission-review-list">{changedActions.map(({ controllerName, action }) => <article key={action.projectActionId}><div><b>{action.description || action.actionName}</b><small>{controllerName} · {action.httpMethod} {action.route}</small></div><span className={action.isAccess ? 'grant' : 'revoke'}>{action.isAccess ? 'فعال می‌شود' : 'غیرفعال می‌شود'}</span>{action.isSensitive && <em>حساس</em>}</article>)}</div><footer><button type="button" className="ghost" disabled={busy} onClick={() => setReviewOpen(false)}>بازگشت به ویرایش</button><button type="button" className="primary" disabled={!changedActions.length || busy} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'تأیید و ذخیره'}</button></footer></section></div>}
  </>;
}

export function Reviews() { return <ReviewsWorkspace/>; }
// Test
