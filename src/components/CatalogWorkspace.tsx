'use client';

import Link from 'next/link';
import { useState } from 'react';
import { resources } from '@/lib/resources';
import { ResourceManager } from './ResourceManager';
import { BrandAssignment } from './CatalogWorkspaces';
import styles from './CategoryCatalog.module.css';

type CatalogSection = 'products' | 'categories' | 'brands' | 'features' | 'categoryFeatures' | 'featureOptions' | 'tags';
const featureTabs = [['features', 'ویژگی‌ها'], ['categoryFeatures', 'ویژگی‌های دسته']] as const;

export function CatalogWorkspace({ section }: { section: CatalogSection }) {
  const [assignedBrand, setAssignedBrand] = useState<{ brandId: number; name: string } | null>(null);
  return <>
    {(section === 'features' || section === 'categoryFeatures') && <nav className={styles.localTabs} aria-label="مدیریت ویژگی‌ها">
      {featureTabs.map(([key, label]) => <Link key={key} href={`/admin/${key}`} aria-current={section === key ? 'page' : undefined}>{label}</Link>)}
    </nav>}
    <ResourceManager key={section} config={resources[section]} onAssignBrand={section === 'brands' ? setAssignedBrand : undefined} />
    {section === 'brands' && assignedBrand && <BrandAssignment brand={assignedBrand} onClose={() => setAssignedBrand(null)} />}
  </>;
}
