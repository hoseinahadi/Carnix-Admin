"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  BarChart3,
  CircleDollarSign,
  Boxes,
  CarFront,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  MessageSquareText,
  FileText,
  FolderTree,
  Image,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  Truck,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { navGroups, resources } from '@/lib/resources';
import { useAuth } from './AuthProvider';
import { AdminUnsavedChangesProvider, useAdminNavigationConfirmation } from './AdminUnsavedChanges';
import styles from './AdminShell.module.scss';

const icons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  products: Package,
  categories: FolderTree,
  brands: Tag,
  tags: Tag,
  features: Settings2,
  featureOptions: Boxes,
  featureValues: Activity,
  categoryFeatures: FolderTree,
  skus: Archive,
  media: Image,
  images: Image,
  productTools: Settings2,
  priceHistory: BarChart3,
  shippingMethods: Truck,
  paymentMethods: ShoppingCart,
  videos: FileText,
  views360: Activity,
  warranties: ShieldCheck,
  orders: ShoppingCart,
  tickets: CircleHelp,
  orderStatuses: Activity,
  carts: ShoppingCart,
  productDiscounts: Tag,
  bundles: Boxes,
  warehouses: Warehouse,
  inventory: Warehouse,
  users: Users,
  roles: ShieldCheck,
  permissions: ShieldCheck,
  contents: FileText,
  'site-settings': Settings2,
  'contact-requests': MessageSquareText,
  reviews: CircleHelp,
  faqs: CircleHelp,
  'site-pages': FileText,
  carrierAssignments: Truck,
  vehiclesMakes: CarFront,
  vehiclesModels: CarFront,
  'api-center': Activity,
  'isaco-sync': CircleDollarSign,
  'supplier-prices': CircleDollarSign,
  'diagnostic-ai': Sparkles,
};

const workspaceSections: Record<string, string[]> = {
  products: ['products', 'categories', 'brands', 'features', 'featureOptions', 'featureValues', 'categoryFeatures', 'skus', 'images', 'media', 'videos', 'views360', 'warranties', 'productTools', 'tags'],
  orders: ['orders', 'carrierAssignments', 'tickets', 'orderStatuses', 'carts'],
  productDiscounts: ['productDiscounts', 'bundles'],
  inventory: ['inventory', 'warehouses'],
  roles: ['roles', 'permissions'],
  contents: ['contents', 'reviews', 'site-pages', 'faqs'],
};

const customCommands = [
  { key: 'productTools', label: 'ابزار محصول', group: 'کاتالوگ' },
  { key: 'carrierAssignments', label: 'پیگیری پیک', group: 'فروش، ارسال و پشتیبانی' },
  { key: 'site-pages', label: 'صفحه‌های ثابت', group: 'محتوا و سایت' },
  { key: 'faqs', label: 'پرسش‌های متداول', group: 'محتوا و سایت' },
] as const;

const sectionMatches = (path: string, key: string) => {
  const section = path.split('/').filter(Boolean)[1];
  return section === key || (workspaceSections[key]?.includes(section) ?? false);
};

type NavGroup = (typeof navGroups)[number];

export function AdminShell({ children }: { children: React.ReactNode }) {
  return <AdminUnsavedChangesProvider><AdminShellFrame>{children}</AdminShellFrame></AdminUnsavedChangesProvider>;
}

function AdminShellFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const confirmNavigation = useAdminNavigationConfirmation();
  const { user, logout } = useAuth();
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandActiveIndex, setCommandActiveIndex] = useState(0);
  const commandInputRef = useRef<HTMLInputElement>(null);
  const commandPanelRef = useRef<HTMLElement>(null);
  const mobilePanelRef = useRef<HTMLElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileCloseButtonRef = useRef<HTMLButtonElement>(null);

  const commandItems = useMemo(() => {
    const primary = navGroups.flatMap(group => group.items.map(([key, label]) => ({ key, label, group: group.title })));
    const known = new Set<string>(primary.map(item => item.key));
    const secondary = Object.values(resources)
      .filter(resource => !known.has(resource.key))
      .map(resource => ({ key: resource.key, label: resource.title, group: resource.group || 'ابزارهای مرتبط' }));
    return [...primary, ...secondary, ...customCommands];
  }, []);
  const commandResults = useMemo(() => {
    const needle = commandQuery.trim().toLocaleLowerCase('fa');
    return commandItems.filter(item => !needle || `${item.label} ${item.group} ${item.key}`.toLocaleLowerCase('fa').includes(needle)).slice(0, 12);
  }, [commandItems, commandQuery]);

  useEffect(() => {
    const preference = window.localStorage.getItem('carnix-admin-sidebar');
    if (preference === 'collapsed') setSidebarExpanded(false);
    else if (preference === 'expanded') setSidebarExpanded(true);
    try {
      const savedGroups = window.localStorage.getItem('carnix-admin-nav-collapsed');
      if (savedGroups) {
        const parsed: unknown = JSON.parse(savedGroups);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          setCollapsedGroups(
            Object.fromEntries(
              Object.entries(parsed).filter((entry): entry is [string, boolean] =>
                typeof entry[1] === 'boolean',
              ),
            ),
          );
        }
      }
    } catch {
      window.localStorage.removeItem('carnix-admin-nav-collapsed');
    }
  }, []);
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen(value => !value);
      }
      if (event.key === 'Escape') { setCommandOpen(false); setMobileOpen(false); }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);
  useEffect(() => {
    if (!commandOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setCommandQuery('');
    setCommandActiveIndex(0);
    const frame = window.requestAnimationFrame(() => commandInputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      previous?.focus();
    };
  }, [commandOpen]);

  useEffect(() => {
    if (!commandOpen || !commandResults.length) return;
    document.getElementById(`command-option-${commandActiveIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [commandActiveIndex, commandOpen, commandResults.length]);

  useEffect(() => {
    if (!mobileOpen) return;
    const frame = window.requestAnimationFrame(() => mobileCloseButtonRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      mobileMenuButtonRef.current?.focus();
    };
  }, [mobileOpen]);

  const trapFocus = (event: React.KeyboardEvent<HTMLElement>, panel: HTMLElement | null) => {
    if (event.key !== 'Tab') return;
    const focusable = panel?.querySelectorAll<HTMLElement>(
      'input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const goToSection = async (key: string) => {
    const href = key === 'dashboard' ? '/admin/dashboard' : key === 'api-center' ? '/admin/api-center' : `/admin/${key}`;
    if (!(await confirmNavigation())) return;
    setCommandOpen(false);
    setMobileOpen(false);
    router.push(href);
  };

  const handleInternalAnchorClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(target instanceof HTMLAnchorElement) || target.target && target.target !== '_self' || target.hasAttribute('download')) return;
    let destination: URL;
    try { destination = new URL(target.href, window.location.href); } catch { return; }
    if (destination.origin !== window.location.origin) return;
    if (destination.pathname === window.location.pathname && destination.search === window.location.search && destination.hash === window.location.hash) return;
    event.preventDefault();
    void confirmNavigation().then(allowed => {
      if (!allowed) return;
      setCommandOpen(false);
      setMobileOpen(false);
      router.push(`${destination.pathname}${destination.search}${destination.hash}`);
    });
  };

  const groups = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return navGroups;
    const items = commandItems
      .filter((item) => `${item.label} ${item.group} ${item.key}`.toLocaleLowerCase().includes(needle))
      .map((item) => [item.key, item.label] as const);
    return items.length ? [{ title: 'نتایج جست‌وجو', items }] : [];
  }, [commandItems, query]);

  const currentLabel = useMemo(() => {
    const section = path.split('/').filter(Boolean)[1];
    const directMatch = commandItems.find(item => item.key === section);
    if (directMatch) return directMatch.label;
    for (const group of navGroups as readonly NavGroup[]) {
      const item = group.items.find(([key]) => sectionMatches(path, key));
      if (item) return item[1];
    }
    return 'داشبورد مدیریتی';
  }, [commandItems, path]);

  const closeMobile = () => setMobileOpen(false);
  const initials = String(user?.name || user?.firstName || user?.userName || 'مدیر').trim().slice(0, 1);
  const displayName = user?.name || user?.firstName || user?.userName || 'مدیر سیستم';

  return (
    <div className={`${styles.shell} ${sidebarExpanded ? styles.expanded : styles.collapsed}`} onClickCapture={handleInternalAnchorClick}>
      <a href="#admin-main" className={styles.skipLink}>پرش به محتوای اصلی</a>
      {mobileOpen && <button className={styles.overlay} aria-label="بستن منوی کناری" onClick={closeMobile} />}

      <aside id="admin-sidebar" ref={mobilePanelRef} onKeyDown={event => { if (mobileOpen) trapFocus(event, mobilePanelRef.current); }} className={`${styles.sidebar} ${mobileOpen ? styles.mobileOpen : ''}`} aria-label="ناوبری مدیریت">
        <div className={styles.brandRow}>
          <Link href="/admin/dashboard" className={styles.brand} onClick={closeMobile} aria-label="داشبورد Carnix">
            <span className={styles.brandMark}>C</span>
            <span className={styles.brandCopy}><strong>Carnix</strong><small>Admin workspace</small></span>
          </Link>
          <button ref={mobileCloseButtonRef} className={styles.sidebarAction} onClick={() => setMobileOpen(false)} aria-label="بستن منو"><X size={18} /></button>
        </div>

        <div className={styles.sidebarSearch}>
          <Search size={16} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی بخش‌ها" aria-label="جست‌وجوی منوی مدیریت" />
          {query && <button onClick={() => setQuery('')} aria-label="پاک کردن جست‌وجو"><X size={14} /></button>}
        </div>

        <nav className={styles.nav}>
          {groups.length === 0 && <p className={styles.navEmpty} role="status">بخشی با این عبارت پیدا نشد.</p>}
          {groups.map((group) => {
            const containsCurrentPage = group.items.some(([key]) => sectionMatches(path, key));
            const isCollapsed = !query && (collapsedGroups[group.title] ?? !containsCurrentPage);
            return (
              <section className={styles.navGroup} key={group.title}>
                <button className={styles.groupTitle} onClick={() => { if (!sidebarExpanded && !mobileOpen) { setSidebarExpanded(true); window.localStorage.setItem('carnix-admin-sidebar', 'expanded'); } setCollapsedGroups((state) => { const next = { ...state, [group.title]: sidebarExpanded || mobileOpen ? !isCollapsed : false }; window.localStorage.setItem('carnix-admin-nav-collapsed', JSON.stringify(next)); return next; }); }} aria-expanded={!isCollapsed}>
                  <span>{group.title}</span><ChevronDown size={14} className={isCollapsed ? styles.chevronCollapsed : ''} />
                </button>
                {!isCollapsed && group.items.map(([key, label]) => {
                  const href = key === 'dashboard' ? '/admin/dashboard' : key === 'api-center' ? '/admin/api-center' : `/admin/${key}`;
                  const active = sectionMatches(path, key);
                  const Icon = icons[key] || Package;
                  return <Link href={href} key={key} onClick={closeMobile} className={`${styles.navLink} ${active ? styles.active : ''}`} aria-current={active ? 'page' : undefined} title={!sidebarExpanded ? label : undefined}><Icon size={18} strokeWidth={active ? 2.3 : 1.8} /><span>{label}</span><ChevronLeft size={14} className={styles.linkArrow} /></Link>;
                })}
              </section>
            );
          })}
        </nav>

        <div className={styles.accountCard}>
          <div className={styles.avatar}>{initials}</div>
          <div className={styles.accountText}><strong>{displayName}</strong><small>{user?.email || user?.phoneNumber || 'نشست فعال'}</small></div>
          <button onClick={() => void logout()} aria-label="خروج از حساب" title="خروج"><LogOut size={17} /></button>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.topbarStart}>
            <button ref={mobileMenuButtonRef} className={`${styles.iconButton} ${styles.mobileMenu}`} aria-controls="admin-sidebar" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} aria-label="باز کردن منوی کناری"><Menu size={20} /></button>
            <button className={`${styles.iconButton} ${styles.desktopToggle}`} aria-controls="admin-sidebar" aria-expanded={sidebarExpanded} onClick={() => setSidebarExpanded((value) => { const next = !value; window.localStorage.setItem('carnix-admin-sidebar', next ? 'expanded' : 'collapsed'); return next; })} aria-label={sidebarExpanded ? 'جمع کردن منو' : 'باز کردن منو'} title={sidebarExpanded ? 'جمع کردن منو' : 'باز کردن منو'}>{sidebarExpanded ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}</button>
            <div className={styles.breadcrumb}><span>مدیریت Carnix</span><ChevronLeft size={14} /><strong>{currentLabel}</strong></div>
          </div>
          <div className={styles.topbarEnd}>
            <button className={styles.commandTrigger} type="button" onClick={() => setCommandOpen(true)} aria-label="جست‌وجوی سریع بخش‌ها" aria-keyshortcuts="Control+K"><Search size={15} /><span>رفتن به بخش…</span><kbd>Ctrl K</kbd></button>
            <Link href={process.env.NEXT_PUBLIC_STORE_URL || 'https://carnix.ir'} target="_blank" rel="noreferrer" className={styles.storeLink}>مشاهده فروشگاه <ChevronLeft size={15} /></Link>
            <div className={styles.topAvatar}>{initials}</div>
          </div>
        </header>
        <div id="admin-main" className={`${styles.content} admin-v3-content`}>{children}</div>
      </main>
      {commandOpen && <div className={styles.commandLayer} role="presentation" onMouseDown={() => setCommandOpen(false)}><section ref={commandPanelRef} onKeyDown={event => trapFocus(event, commandPanelRef.current)} className={styles.commandPalette} role="dialog" aria-modal="true" aria-labelledby="command-title" onMouseDown={event => event.stopPropagation()}><header><Search size={18} /><input ref={commandInputRef} value={commandQuery} onChange={event => { setCommandQuery(event.target.value); setCommandActiveIndex(0); }} onKeyDown={event => { if (!commandResults.length) return; if (event.key === 'ArrowDown') { event.preventDefault(); setCommandActiveIndex(index => (index + 1) % commandResults.length); } else if (event.key === 'ArrowUp') { event.preventDefault(); setCommandActiveIndex(index => (index - 1 + commandResults.length) % commandResults.length); } else if (event.key === 'Enter') { event.preventDefault(); goToSection(commandResults[commandActiveIndex]?.key ?? commandResults[0].key); } }} placeholder="نام بخش یا عملیات را بنویسید…" aria-label="جست‌وجوی سریع" aria-controls="command-options" aria-activedescendant={commandResults.length ? `command-option-${commandActiveIndex}` : undefined}/><kbd>Esc</kbd></header><div className={styles.commandResults}><span id="command-title">بخش‌های مدیریت</span><div id="command-options" role="listbox" aria-label="بخش‌های مدیریت">{commandResults.map((item, index) => { const Icon = icons[item.key] || Settings2; const active = index === commandActiveIndex; return <button id={`command-option-${index}`} role="option" aria-selected={active} type="button" key={item.key} onMouseEnter={() => setCommandActiveIndex(index)} onClick={() => goToSection(item.key)}><i><Icon size={17} /></i><span><b>{item.label}</b><small>{item.group}</small></span><ChevronLeft size={15} /></button>; })}</div>{!commandResults.length && <p role="status">بخشی با این عبارت پیدا نشد.</p>}</div></section></div>}
    </div>
  );
}
