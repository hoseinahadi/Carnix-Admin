'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Boxes, FolderTree, Package, SlidersHorizontal, Tags } from 'lucide-react';
import { resources } from '@/lib/resources';
import { ResourceManager } from './ResourceManager';
import { WorkspaceNav } from './WorkspaceNav';
import { BrandsWorkspace } from './CatalogWorkspaces';
import styles from './CatalogWorkspaces.module.css';

type CatalogSection = 'products' | 'categories' | 'brands' | 'features';
const items = [
  { key: 'products', label: 'محصولات', hint: 'کالا، قیمت و انتشار', icon: Package },
  { key: 'categories', label: 'دسته‌بندی‌ها', hint: 'ساختار درختی فروشگاه', icon: FolderTree },
  { key: 'brands', label: 'برندها', hint: 'سازنده و هویت برند', icon: Tags },
  { key: 'features', label: 'ویژگی‌ها', hint: 'مشخصات فنی و فیلتر', icon: SlidersHorizontal },
] as const;

export function CatalogWorkspace({ section }: { section: CatalogSection }) {
  const [brandView, setBrandView] = useState<'manage' | 'assign'>('manage');
  return <>
    <nav className="catalog-workspace-nav" aria-label="مرکز کاتالوگ">
      <div><span><Boxes aria-hidden="true"/></span><section><b>کاتالوگ</b><small>بخش‌های اصلی</small></section></div>
      <div className="catalog-workspace-links">{items.map(({ key, label, hint, icon: Icon }) => <Link key={key} href={`/admin/${key}`} className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined}><Icon/><span><b>{label}</b><small>{hint}</small></span></Link>)}</div>
    </nav>
    <WorkspaceNav section={section} hideCurrent/>
    {section === 'brands' && <nav className={styles.brandViewSwitch} aria-label="ابزارهای مدیریت برند">
      <button type="button" className={brandView === 'manage' ? styles.activeBrandView : ''} aria-pressed={brandView === 'manage'} onClick={() => setBrandView('manage')}>فهرست و اطلاعات برندها</button>
      <button type="button" className={brandView === 'assign' ? styles.activeBrandView : ''} aria-pressed={brandView === 'assign'} onClick={() => setBrandView('assign')}>تخصیص محصولات به برند</button>
    </nav>}
    {section === 'brands' && brandView === 'assign'
      ? <BrandsWorkspace />
      : <ResourceManager key={section} config={resources[section]}/>}
  </>;
}
