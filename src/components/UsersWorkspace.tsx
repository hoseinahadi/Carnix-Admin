'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronLeft, Eye, EyeOff, KeyRound, LoaderCircle, Pencil, Plus, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Trash2, UserRound, UsersRound, X } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { formatTehranDateTime } from '@/lib/tehran-date';
import { useConfirm } from './ConfirmProvider';
import { useToast } from './Toast';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { PageSizePicker } from './PageSizePicker';
import styles from './UsersWorkspace.module.css';

type UserRow = {
  userId: number;
  userName: string;
  name?: string;
  family?: string;
  phoneNumber?: string;
  email?: string;
  roleName?: string;
  roleIds?: number[];
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt?: string | null;
};
type Role = { roleId: number; roleName: string; displayName?: string; roleLevel?: number; isActive?: boolean };
type TabKey = 'all' | 'admins' | 'active' | 'inactive';
type SortKey = 'id' | 'name' | 'lastLogin';
type Draft = { userName: string; name: string; family: string; phoneNumber: string; email: string; roleName: string; password: string; confirmPassword: string; isActive: boolean };
type RoleDraft = { roleName: string; displayName: string; description: string };

const blankDraft: Draft = { userName: '', name: '', family: '', phoneNumber: '', email: '', roleName: '', password: '', confirmPassword: '', isActive: true };
const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'all', label: 'همه کاربران' },
  { key: 'admins', label: 'مدیران' },
  { key: 'active', label: 'فعال' },
  { key: 'inactive', label: 'غیرفعال' },
];
const normalized = (value: unknown) => String(value ?? '').trim().toLocaleLowerCase('fa-IR');
const fullName = (user: UserRow) => [user.name, user.family].filter(Boolean).join(' ').trim() || user.userName || `کاربر ${user.userId}`;
const isAdminRole = (roleName: string) => {
  const value = normalized(roleName).replace(/[\s_-]+/g, '');
  return value.includes('مدیر') || value.includes('admin') || value.includes('superuser');
};
const text = (value: unknown) => String(value ?? '').trim();

export function UsersWorkspace() {
  const { confirm } = useConfirm();
  const { show } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [tab, setTab] = useState<TabKey>('all');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('id');
  const [catalogDialog, setCatalogDialog] = useState<'filter' | 'sort' | null>(null);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [roleDraft, setRoleDraft] = useState<RoleDraft>({ roleName: '', displayName: '', description: '' });
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleError, setRoleError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [detailUser, setDetailUser] = useState<UserRow | null>(null);
  const [passwordUser, setPasswordUser] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const userSearchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus(Boolean(editing) && !roleDialogOpen, () => { if (!saving) setEditing(null); });
  const closePasswordDialog = () => {
    setPasswordUser(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError('');
  };
  const startPasswordChange = (user: UserRow) => {
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError('');
    setPasswordUser(user);
  };
  const passwordDialogRef = useDialogFocus(Boolean(passwordUser), () => { if (!passwordSaving) closePasswordDialog(); });
  const detailDialogRef = useDialogFocus(Boolean(detailUser), () => setDetailUser(null));
  const catalogDialogRef = useDialogFocus(Boolean(catalogDialog), () => setCatalogDialog(null));
  const roleDialogRef = useDialogFocus(roleDialogOpen, () => { if (!roleSaving) setRoleDialogOpen(false); });
  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!passwordUser || passwordSaving) return;
    if (!/^[A-Za-z0-9]{8,1024}$/.test(newPassword)) {
      setPasswordError('رمز باید حداقل ۸ نویسه و فقط شامل حروف انگلیسی و عدد باشد.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('رمز جدید و تکرار آن یکسان نیستند.');
      return;
    }
    setPasswordSaving(true);
    setPasswordError('');
    try {
      await api(`api/Users/ChangePassword/${encodeURIComponent(String(passwordUser.userId))}`, {
        method: 'PUT', body: { newPassword, confirmPassword },
      });
      show(`رمز عبور ${fullName(passwordUser)} تغییر کرد. رمز تازه را از راه امن به کاربر برسانید.`);
      closePasswordDialog();
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'تغییر رمز انجام نشد.');
    } finally { setPasswordSaving(false); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersResult, rolesResult] = await Promise.allSettled([
        api('api/Users/GetAll'),
        api('api/Roles/GetAll'),
      ]);
      if (usersResult.status !== 'fulfilled') throw usersResult.reason;
      const rows = unwrapList(usersResult.value) as UserRow[];
      setUsers(rows.filter(row => Number(row.userId) > 0));
      if (rolesResult.status === 'fulfilled') {
        const availableRoles = unwrapList(rolesResult.value) as Role[];
        setRoles(availableRoles.filter(role => role.isActive !== false));
      } else setRoles([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'دریافت حساب‌های کاربری انجام نشد.');
      setUsers([]);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector('[role="dialog"][aria-modal="true"]') ||
          (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))) return;
      event.preventDefault();
      userSearchRef.current?.focus();
    };
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);

  const counts = useMemo(() => ({
    all: users.length,
    admins: users.filter(user => isAdminRole(user.roleName ?? '')).length,
    active: users.filter(user => user.isActive).length,
    inactive: users.filter(user => !user.isActive).length,
  }), [users]);

  const filtered = useMemo(() => {
    const needle = normalized(query);
    return users.filter(user => {
      const matchesTab = tab === 'all' ||
        (tab === 'admins' && isAdminRole(user.roleName ?? '')) ||
        (tab === 'active' && user.isActive) || (tab === 'inactive' && !user.isActive);
      const search = normalized(`${user.userId} ${user.userName} ${fullName(user)} ${user.phoneNumber} ${user.email} ${user.roleName}`);
      return matchesTab && (!roleFilter || user.roleName === roleFilter) && (!needle || search.includes(needle));
    }).sort((left, right) => sortBy === 'name'
      ? fullName(left).localeCompare(fullName(right), 'fa')
      : sortBy === 'lastLogin'
        ? String(right.lastLoginAt ?? '').localeCompare(String(left.lastLoginAt ?? ''))
        : Number(right.userId) - Number(left.userId));
  }, [users, tab, query, roleFilter, sortBy]);

  useEffect(() => { setPage(1); }, [tab, query, roleFilter, pageSize]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  const startCreate = () => {
    setDraft({ ...blankDraft, roleName: roles[0]?.roleName ?? 'User' });
    setEditing({ userId: 0, userName: '', isActive: true });
  };
  const startEdit = (user: UserRow) => {
    setDraft({
      userName: user.userName ?? '', name: user.name ?? '', family: user.family ?? '',
      phoneNumber: user.phoneNumber ?? '', email: user.email ?? '',
      roleName: roles.find(role => role.roleId === user.roleIds?.[0])?.roleName ?? '',
      password: '', confirmPassword: '', isActive: user.isActive,
    });
    setEditing(user);
  };

  const save = async () => {
    if (saving || !editing) return;
    if (!draft.userName.trim()) { show('نام کاربری الزامی است.', 'error'); return; }
    if (!editing.userId && !/^[A-Za-z0-9]{8,1024}$/.test(draft.password)) { show('رمز باید حداقل ۸ نویسه و فقط شامل حروف انگلیسی و عدد باشد.', 'error'); return; }
    if (!editing.userId && draft.password !== draft.confirmPassword) { show('تکرار رمز عبور با رمز واردشده یکسان نیست.', 'error'); return; }
    setSaving(true);
    try {
      if (editing.userId) {
        await api(`api/Users/Update/${editing.userId}`, {
          method: 'PUT',
          body: {
            userName: draft.userName.trim(), name: draft.name.trim(), family: draft.family.trim(),
            phoneNumber: draft.phoneNumber.trim(), email: draft.email.trim(), roleName: draft.roleName,
            isActive: draft.isActive,
          },
        });
        show('حساب کاربری ویرایش شد.');
      } else {
        await api('api/Users/Create', {
          method: 'POST',
          body: {
            userName: draft.userName.trim(), name: draft.name.trim(), family: draft.family.trim(),
            phoneNumber: draft.phoneNumber.trim(), email: draft.email.trim(), roleName: draft.roleName,
            password: draft.password, confirmPassword: draft.confirmPassword,
          },
        });
        show('حساب کاربری جدید ساخته شد.');
      }
      setEditing(null);
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'ذخیرهٔ حساب کاربری انجام نشد.', 'error'); }
    finally { setSaving(false); }
  };

  const remove = async (user: UserRow) => {
    if (!(await confirm({ title: 'حذف حساب کاربری', message: `حساب «${fullName(user)}» و وابستگی‌های دسترسی آن حذف شود؟`, confirmLabel: 'حذف حساب', danger: true }))) return;
    try {
      await api(`api/Users/Delete/${user.userId}`, { method: 'DELETE' });
      show('حساب کاربری حذف شد.');
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'حذف حساب کاربری انجام نشد.', 'error'); }
  };

  const toggleActive = async (user: UserRow) => {
    try {
      await api(`api/Users/Update/${user.userId}`, {
        method: 'PUT', body: {
          userName: user.userName, name: user.name ?? '', family: user.family ?? '',
          phoneNumber: user.phoneNumber ?? '', email: user.email ?? '',
          roleName: roles.find(role => role.roleId === user.roleIds?.[0])?.roleName ?? '',
          isActive: !user.isActive,
        },
      });
      show(user.isActive ? 'حساب غیرفعال شد.' : 'حساب فعال شد.');
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'تغییر وضعیت حساب انجام نشد.', 'error'); }
  };

  const statusText = (user: UserRow) => user.isActive ? 'فعال' : 'غیرفعال';
  const roleLabel = (user: UserRow) => {
    const role = roles.find(item => item.roleId === user.roleIds?.[0] || normalized(item.roleName) === normalized(user.roleName));
    if (role?.displayName?.trim()) return role.displayName.trim();
    const technicalName = normalized(role?.roleName ?? user.roleName).replace(/[\s_-]+/g, '');
    if (['admin', 'administrator', 'superadmin', 'systemadmin'].includes(technicalName)) return 'مدیر سیستم';
    if (['user', 'customer', 'normaluser'].includes(technicalName)) return 'کاربر عادی';
    return role?.roleName || user.roleName || 'بدون نقش';
  };
  const createRole = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (roleSaving) return;
    const roleName = roleDraft.roleName.trim();
    const displayName = roleDraft.displayName.trim();
    if (!/^[A-Za-z][A-Za-z0-9._-]{1,49}$/.test(roleName)) {
      setRoleError('نام فنی نقش باید با حرف انگلیسی شروع شود و فقط حروف، عدد، نقطه، خط تیره یا زیرخط داشته باشد.');
      return;
    }
    if (!displayName) { setRoleError('عنوان نمایشی نقش را وارد کنید.'); return; }
    setRoleSaving(true); setRoleError('');
    try {
      await api('api/Roles/Create', { method: 'POST', body: {
        roleName, displayName, description: roleDraft.description.trim(), isActive: true, roleLevel: null,
      } });
      const availableRoles = unwrapList(await api('api/Roles/GetAll')) as Role[];
      setRoles(availableRoles.filter(role => role.isActive !== false));
      setDraft(current => ({ ...current, roleName }));
      setRoleDialogOpen(false);
      setRoleDraft({ roleName: '', displayName: '', description: '' });
      show(`نقش «${displayName}» ساخته و برای این کاربر انتخاب شد.`);
    } catch (cause) {
      setRoleError(cause instanceof Error ? cause.message : 'ساخت نقش انجام نشد.');
    } finally { setRoleSaving(false); }
  };

  return <main className={styles.page}>
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>کاربران و دسترسی</span><h1>حساب‌های کاربری</h1><p>حساب‌های مدیران و کاربران پنل را جست‌وجو و مدیریت کنید.</p></div>
      <button className={styles.addButton} type="button" onClick={startCreate}><Plus size={16}/>کاربر جدید</button>
    </div>
    {error && <div className={styles.error} role="alert"><span>{error}</span><button type="button" onClick={() => void load()}><RefreshCw size={15} /> تلاش دوباره</button></div>}
    <section className={styles.panel} aria-label="فهرست حساب‌های کاربری">
      <div className={styles.tabs} role="tablist" aria-label="فیلتر حساب‌ها">
        {tabs.map(item => <button key={item.key} type="button" role="tab" aria-label={`${item.label}، ${counts[item.key].toLocaleString('fa-IR')} حساب`} aria-selected={tab === item.key} className={tab === item.key ? styles.selectedTab : ''} onClick={() => setTab(item.key)}>
          {item.label}<span>{counts[item.key].toLocaleString('fa-IR')}</span>
        </button>)}
      </div>
      <div className={styles.toolbar}>
        <label className={styles.search}><Search size={17} aria-hidden="true" /><input ref={userSearchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="نام، نام کاربری یا موبایل را جست‌وجو کنید" aria-label="جست‌وجوی حساب کاربری" />{query ? <button type="button" aria-label="پاک‌کردن جست‌وجو" onClick={() => setQuery('')}><X size={15} /></button> : <kbd aria-hidden="true">/</kbd>}</label>
        <button type="button" className={styles.refresh} onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : undefined}/>به‌روزرسانی</button>
        <div className={styles.listActions}><button type="button" className={`${styles.toolButton} ${roleFilter ? styles.toolActive : ''}`} onClick={() => setCatalogDialog('filter')} aria-label="فیلتر کاربران" title="فیلترها"><SlidersHorizontal size={17}/></button><button type="button" className={styles.toolButton} onClick={() => setCatalogDialog('sort')} aria-label="مرتب‌سازی کاربران" title="مرتب‌سازی"><ArrowDownUp size={17}/></button></div>
      </div>
      {loading ? <div className={styles.loading} role="status"><LoaderCircle size={19} className={styles.spinning} /> در حال دریافت حساب‌ها…</div>
        : visible.length ? <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>کاربر</th><th>شناسه</th><th>موبایل</th><th>نقش</th><th>وضعیت</th><th>عملیات</th></tr></thead>
              <tbody>{visible.map(user => <tr key={user.userId}>
                <td data-label="کاربر"><div className={styles.identity}><span className={styles.avatar}><UserRound size={17} /></span><span><strong>{fullName(user)}</strong><small dir="ltr">{user.userName}</small></span></div></td>
                <td data-label="شناسه">{user.userId.toLocaleString('fa-IR')}</td>
                <td data-label="موبایل" dir="ltr">{user.phoneNumber || '—'}</td>
                <td data-label="نقش"><span className={styles.role}><ShieldCheck size={14} />{roleLabel(user)}</span></td>
                <td data-label="وضعیت"><button type="button" className={`${styles.status} ${user.isActive ? styles.active : styles.inactive}`} onClick={() => void toggleActive(user)} aria-label={`${statusText(user)}؛ تغییر وضعیت ${fullName(user)}`}><span />{statusText(user)}</button></td>
                <td data-label="عملیات"><div className={styles.actions}><button type="button" onClick={() => setDetailUser(user)} aria-label={`جزئیات ${fullName(user)}`} title="جزئیات"><Eye size={15}/></button><button type="button" onClick={() => startEdit(user)} aria-label={`ویرایش ${fullName(user)}`} title="ویرایش"><Pencil size={15}/></button><button type="button" className={styles.passwordAction} onClick={() => startPasswordChange(user)} aria-label={`تغییر رمز ${fullName(user)}`} title={`تغییر رمز ${fullName(user)}`}><KeyRound size={15}/><span>تغییر رمز</span></button><button type="button" className={styles.delete} onClick={() => void remove(user)} aria-label={`حذف ${fullName(user)}`} title="حذف"><Trash2 size={15}/></button></div></td>
              </tr>)}</tbody>
            </table>
          </div>
          <footer className={styles.pagination}><span>{((page - 1) * pageSize + 1).toLocaleString('fa-IR')} تا {Math.min(page * pageSize, filtered.length).toLocaleString('fa-IR')} از {filtered.length.toLocaleString('fa-IR')} ردیف</span><PageSizePicker value={pageSize} values={[10, 25, 50]} onChange={size => { setPage(1); setPageSize(size); }}/><div><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} aria-label="صفحهٔ قبل"><ChevronLeft size={16} /></button><span>{page.toLocaleString('fa-IR')} / {pageCount.toLocaleString('fa-IR')}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)} aria-label="صفحهٔ بعد"><ChevronLeft size={16} /></button></div></footer>
        </> : <div className={styles.empty}><UsersRound size={25} /><strong>{query ? 'حسابی با این مشخصات پیدا نشد.' : 'در این فهرست حسابی وجود ندارد.'}</strong><span>فیلتر یا عبارت جست‌وجو را تغییر دهید.</span></div>}
    </section>

    {editing && <div className={styles.overlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setEditing(null); }}>
      <section ref={dialogRef} tabIndex={-1} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="users-dialog-title">
        <header><div><span className={styles.dialogIcon}><UserRound size={19} /></span><div><h2 id="users-dialog-title">{editing.userId ? 'ویرایش حساب کاربری' : 'افزودن کاربر'}</h2><p>{editing.userId ? `شناسه ${editing.userId.toLocaleString('fa-IR')}` : 'اطلاعات حساب جدید را وارد کنید.'}</p></div></div><button type="button" onClick={() => setEditing(null)} disabled={saving} aria-label="بستن"><X size={19} /></button></header>
        <div className={styles.form}>
          <label>نام کاربری *<input autoComplete="username" value={draft.userName} onChange={event => setDraft(value => ({ ...value, userName: event.target.value }))} /></label>
          <label>نام<input autoComplete="given-name" value={draft.name} onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} /></label>
          <label>نام خانوادگی<input autoComplete="family-name" value={draft.family} onChange={event => setDraft(value => ({ ...value, family: event.target.value }))} /></label>
          <label>موبایل<input dir="ltr" inputMode="tel" autoComplete="tel" value={draft.phoneNumber} onChange={event => setDraft(value => ({ ...value, phoneNumber: event.target.value }))} /></label>
          <label>ایمیل<input dir="ltr" type="email" autoComplete="email" value={draft.email} onChange={event => setDraft(value => ({ ...value, email: event.target.value }))} /></label>
          <div className={styles.roleField}><label>نقش *<select value={draft.roleName} onChange={event => setDraft(value => ({ ...value, roleName: event.target.value }))}><option value="">انتخاب نقش</option>{roles.map(role => <option key={role.roleId} value={role.roleName}>{role.displayName || role.roleName}</option>)}</select>{!roles.length && <small className={styles.help}>فهرست نقش‌ها دریافت نشد؛ برای ثبت تغییر نقش، فهرست نقش‌ها را بررسی کنید.</small>}</label><button type="button" className={styles.roleCreateButton} onClick={() => { setRoleError(''); setRoleDialogOpen(true); }}><Plus size={14}/>نقش جدید</button></div>
          {!editing.userId && <><label>رمز عبور *<input type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={draft.password} onChange={event => setDraft(value => ({ ...value, password: event.target.value }))} /><small className={styles.help}>حداقل ۸ نویسه؛ فقط حروف انگلیسی و عدد.</small></label><label>تکرار رمز عبور *<input type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={draft.confirmPassword} onChange={event => setDraft(value => ({ ...value, confirmPassword: event.target.value }))} /></label></>}
          {editing.userId > 0 && <label className={styles.activeField}><input type="checkbox" checked={draft.isActive} onChange={event => setDraft(value => ({ ...value, isActive: event.target.checked }))} /> حساب فعال باشد</label>}
        </div>
        <footer><button type="button" className={styles.cancel} disabled={saving} onClick={() => setEditing(null)}>انصراف</button><button type="button" className={styles.submit} disabled={saving || !draft.roleName} onClick={() => void save()}>{saving ? <LoaderCircle size={16} className={styles.spinning} /> : <Check size={16} />}{saving ? 'در حال ذخیره…' : editing.userId ? 'ذخیره تغییرات' : 'ثبت کاربر'}</button></footer>
      </section>
    </div>}
    {passwordUser && <div className={styles.overlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !passwordSaving) closePasswordDialog(); }}>
      <section ref={passwordDialogRef} tabIndex={-1} className={styles.passwordDialog} role="dialog" aria-modal="true" aria-labelledby="users-password-title">
        <header><div><span className={styles.dialogIcon}><KeyRound size={19}/></span><div><h2 id="users-password-title">تغییر رمز عبور</h2><p>{fullName(passwordUser)} · {passwordUser.userName}</p></div></div><button type="button" onClick={closePasswordDialog} disabled={passwordSaving} aria-label="بستن"><X size={19}/></button></header>
        <form onSubmit={event => void changePassword(event)}>
          <p>رمز تازه به‌صورت امن ذخیره می‌شود. آن را از راه امن در اختیار کاربر بگذارید.</p>
          <label>رمز جدید<div className={styles.passwordInput}><input autoFocus type={showNewPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={1024} required value={newPassword} onChange={event => setNewPassword(event.target.value)}/><button type="button" onClick={() => setShowNewPassword(value => !value)} aria-label={showNewPassword ? 'پنهان کردن رمز جدید' : 'نمایش رمز جدید'} aria-pressed={showNewPassword}>{showNewPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
          <label>تکرار رمز جدید<div className={styles.passwordInput}><input type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={1024} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}/><button type="button" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? 'پنهان کردن تکرار رمز' : 'نمایش تکرار رمز'} aria-pressed={showConfirmPassword}>{showConfirmPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
          <small>حداقل ۸ نویسه؛ فقط حروف انگلیسی و عدد.</small>
          {passwordError && <div className={styles.passwordError} role="alert">{passwordError}</div>}
          <footer><button type="button" className={styles.cancel} disabled={passwordSaving} onClick={closePasswordDialog}>انصراف</button><button type="submit" className={styles.submit} disabled={passwordSaving}>{passwordSaving ? <LoaderCircle size={16} className={styles.spinning}/> : <KeyRound size={16}/>}{passwordSaving ? 'در حال ذخیره…' : 'ثبت رمز جدید'}</button></footer>
        </form>
      </section>
    </div>}
    {roleDialogOpen && <div className={`${styles.overlay} ${styles.roleOverlay}`} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !roleSaving) setRoleDialogOpen(false); }}>
      <section ref={roleDialogRef} tabIndex={-1} className={styles.roleDialog} role="dialog" aria-modal="true" aria-labelledby="users-role-title">
        <header><div><span className={styles.dialogIcon}><ShieldCheck size={19}/></span><div><h2 id="users-role-title">ساخت نقش جدید</h2><p>نقش بعد از ساخت در همین فرم انتخاب می‌شود.</p></div></div><button type="button" onClick={() => setRoleDialogOpen(false)} disabled={roleSaving} aria-label="بستن"><X size={19}/></button></header>
        <form onSubmit={event => void createRole(event)}>
          <label>نام فنی نقش *<input autoFocus dir="ltr" autoComplete="off" maxLength={50} placeholder="مثلاً ContentEditor" value={roleDraft.roleName} onChange={event => setRoleDraft(current => ({ ...current, roleName: event.target.value }))}/><small>با حرف انگلیسی شروع شود؛ از این شناسه در دسترسی‌های سیستم استفاده می‌شود.</small></label>
          <label>عنوان نمایشی *<input maxLength={100} placeholder="مثلاً ویراستار محتوا" value={roleDraft.displayName} onChange={event => setRoleDraft(current => ({ ...current, displayName: event.target.value }))}/></label>
          <label>توضیحات<input maxLength={500} value={roleDraft.description} onChange={event => setRoleDraft(current => ({ ...current, description: event.target.value }))}/></label>
          <p className={styles.roleNote}>این نقش بدون دسترسی اختصاصی ساخته می‌شود؛ دسترسی‌های آن را می‌توانید بعداً از صفحهٔ «تنظیم دسترسی‌ها» تعریف کنید.</p>
          {roleError && <div className={styles.passwordError} role="alert">{roleError}</div>}
          <footer><button type="button" className={styles.cancel} disabled={roleSaving} onClick={() => setRoleDialogOpen(false)}>انصراف</button><button type="submit" className={styles.submit} disabled={roleSaving || !roleDraft.roleName.trim() || !roleDraft.displayName.trim()}>{roleSaving ? <LoaderCircle size={16} className={styles.spinning}/> : <Plus size={16}/>} {roleSaving ? 'در حال ساخت…' : 'ساخت و انتخاب نقش'}</button></footer>
        </form>
      </section>
    </div>}
    {detailUser && <div className={styles.overlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDetailUser(null); }}>
      <section ref={detailDialogRef} tabIndex={-1} className={styles.detailDialog} role="dialog" aria-modal="true" aria-labelledby="users-detail-title">
        <header><div><span className={styles.dialogIcon}><UserRound size={19}/></span><div><h2 id="users-detail-title">جزئیات حساب کاربری</h2><p>{fullName(detailUser)}</p></div></div><button type="button" onClick={() => setDetailUser(null)} aria-label="بستن"><X size={19}/></button></header>
        <dl className={styles.detailGrid}><div><dt>شناسه</dt><dd>{detailUser.userId.toLocaleString('fa-IR')}</dd></div><div><dt>نام کاربری</dt><dd dir="ltr">{detailUser.userName || '—'}</dd></div><div><dt>نام و نام خانوادگی</dt><dd>{fullName(detailUser)}</dd></div><div><dt>موبایل</dt><dd dir="ltr">{detailUser.phoneNumber || '—'}</dd></div><div><dt>ایمیل</dt><dd dir="ltr">{detailUser.email || '—'}</dd></div><div><dt>نقش</dt><dd>{roleLabel(detailUser)}</dd></div><div><dt>وضعیت</dt><dd>{statusText(detailUser)}</dd></div><div><dt>آخرین ورود</dt><dd>{detailUser.lastLoginAt ? formatTehranDateTime(detailUser.lastLoginAt) : 'ثبت نشده'}</dd></div></dl>
        <footer><button type="button" className={styles.cancel} onClick={() => setDetailUser(null)}>بستن</button><button type="button" className={styles.cancel} onClick={() => { startPasswordChange(detailUser); setDetailUser(null); }}><KeyRound size={15}/>تغییر رمز</button><button type="button" className={styles.submit} onClick={() => { setDetailUser(null); startEdit(detailUser); }}><Pencil size={15}/>ویرایش حساب</button></footer>
      </section>
    </div>}
    {catalogDialog && <div className={styles.overlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setCatalogDialog(null); }}>
      <section ref={catalogDialogRef} tabIndex={-1} className={styles.catalogDialog} role="dialog" aria-modal="true" aria-labelledby="users-catalog-dialog-title">
        <header><h2 id="users-catalog-dialog-title">{catalogDialog === 'sort' ? 'مرتب‌سازی حساب‌ها' : 'فیلتر حساب‌ها'}</h2><button type="button" onClick={() => setCatalogDialog(null)} aria-label="بستن"><X size={18}/></button></header>
        {catalogDialog === 'sort' ? <div className={styles.catalogChoices}>{([['id','شناسه؛ جدیدترین ابتدا'],['name','نام؛ الفبایی'],['lastLogin','آخرین ورود؛ جدیدترین ابتدا']] as const).map(([key,label]) => <label key={key}><input type="radio" name="users-sort" checked={sortBy === key} onChange={() => setSortBy(key)}/>{label}</label>)}</div> : <div className={styles.catalogFilter}><label>نقش<select value={roleFilter} onChange={event => setRoleFilter(event.target.value)}><option value="">همهٔ نقش‌ها</option>{roles.map(role => <option key={role.roleId} value={role.roleName}>{role.displayName || role.roleName}</option>)}</select></label><button type="button" className={styles.clearFilter} onClick={() => setRoleFilter('')}>پاک‌کردن فیلتر</button></div>}
        <footer><button type="button" className={styles.submit} onClick={() => setCatalogDialog(null)}>اعمال</button></footer>
      </section>
    </div>}
  </main>;
}
