'use client';

import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { resources } from '@/lib/resources';
import { WorkspaceNav } from '@/components/WorkspaceNav';

const WorkspaceLoading = () => (
  <div className="loading card" role="status" aria-live="polite">
    <i />
    <span>در حال آماده‌سازی این بخش…</span>
  </div>
);

const dynamicWorkspace = (
  load: () => Promise<{ default: ComponentType<any> }>,
) => dynamic<any>(load, { loading: WorkspaceLoading });

const ResourceManager = dynamicWorkspace(() =>
  import('@/components/ResourceManager').then(module => ({ default: module.ResourceManager })),
);
const ProductTools = dynamicWorkspace(() =>
  import('@/components/ProductTools').then(module => ({ default: module.ProductTools })),
);
const FeatureValuesWorkspace = dynamicWorkspace(() =>
  import('@/components/FeatureValuesWorkspace').then(module => ({ default: module.FeatureValuesWorkspace })),
);
const SkuWorkspace = dynamicWorkspace(() =>
  import('@/components/SkuWorkspace').then(module => ({ default: module.SkuWorkspace })),
);
const ProductWarrantyWorkspace = dynamicWorkspace(() =>
  import('@/components/ProductWarrantyWorkspace').then(module => ({ default: module.ProductWarrantyWorkspace })),
);
const ProductAssetsWorkspace = dynamicWorkspace(() =>
  import('@/components/ProductAssetsWorkspace').then(module => ({ default: module.ProductAssetsWorkspace })),
);
const AccessWorkspace = dynamicWorkspace(() =>
  import('@/components/AccessWorkspace').then(module => ({ default: module.AccessWorkspace })),
);
const UsersWorkspace = dynamicWorkspace(() =>
  import('@/components/UsersWorkspace').then(module => ({ default: module.UsersWorkspace })),
);
const SalesWorkspace = dynamicWorkspace(() =>
  import('@/components/SalesWorkspace').then(module => ({ default: module.SalesWorkspace })),
);
const CampaignWorkspace = dynamicWorkspace(() =>
  import('@/components/CampaignWorkspace').then(module => ({ default: module.CampaignWorkspace })),
);
const ContentWorkspace = dynamicWorkspace(() =>
  import('@/components/ContentWorkspace').then(module => ({ default: module.ContentWorkspace })),
);
const InventoryManagementWorkspace = dynamicWorkspace(() =>
  import('@/components/InventoryManagementWorkspace').then(module => ({ default: module.InventoryManagementWorkspace })),
);
const CatalogWorkspace = dynamicWorkspace(() =>
  import('@/components/CatalogWorkspace').then(module => ({ default: module.CatalogWorkspace })),
);
const DiagnosticAiWorkspace = dynamicWorkspace(() =>
  import('@/components/DiagnosticAiWorkspace').then(module => ({ default: module.DiagnosticAiWorkspace })),
);
const SupplierPricesWorkspace = dynamicWorkspace(() =>
  import('@/components/SupplierPricesWorkspace').then(module => ({ default: module.SupplierPricesWorkspace })),
);
const IsacoSyncWorkspace = dynamicWorkspace(() =>
  import('@/components/IsacoSyncWorkspace').then(module => ({ default: module.IsacoSyncWorkspace })),
);
const SiteSettingsWorkspace = dynamicWorkspace(() =>
  import('@/components/SiteSettingsWorkspace').then(module => ({ default: module.SiteSettingsWorkspace })),
);
const ContactRequestsWorkspace = dynamicWorkspace(() =>
  import('@/components/ContactRequestsWorkspace').then(module => ({ default: module.ContactRequestsWorkspace })),
);
const MechanicScheduleWorkspace = dynamicWorkspace(() =>
  import('@/components/MechanicScheduleWorkspace').then(module => ({ default: module.MechanicScheduleWorkspace })),
);

export default function Page() {
  const params = useParams<{ section: string }>();
  const section = String(params.section);

  const withWorkspace = (content: ReactNode) => <><WorkspaceNav section={section} />{content}</>;

  if (section === 'permissions' || section === 'roles') return <AccessWorkspace section={section}/>;
  if (section === 'users') return <UsersWorkspace />;
  if (section === 'productTools') return <ProductTools />;
  if (section === 'featureValues') return <FeatureValuesWorkspace />;
  if (section === 'skus') return <SkuWorkspace />;
  if (section === 'warranties') return <ProductWarrantyWorkspace />;
  if (section === 'inventory' || section === 'warehouses') return <InventoryManagementWorkspace section={section}/>;
  if (['products', 'categories', 'brands', 'features', 'categoryFeatures', 'featureOptions', 'tags'].includes(section)) return <CatalogWorkspace section={section}/>;
  if (['orders', 'carrierAssignments', 'tickets', 'orderStatuses', 'carts', 'priceHistory'].includes(section)) return <SalesWorkspace section={section as 'orders' | 'carrierAssignments' | 'tickets' | 'orderStatuses' | 'carts' | 'priceHistory'}/>;
  if (section === 'productDiscounts' || section === 'bundles') return <CampaignWorkspace section={section}/>;
  if (section === 'contents' || section === 'reviews' || section === 'site-pages' || section === 'faqs') return <ContentWorkspace section={section}/>;
  if (section === 'diagnostic-ai') return <DiagnosticAiWorkspace />;
  if (section === 'supplier-prices') return <SupplierPricesWorkspace />;
  if (section === 'isaco-sync') return <IsacoSyncWorkspace />;
  if (section === 'site-settings') return <SiteSettingsWorkspace />;
  if (section === 'contact-requests') return <ContactRequestsWorkspace />;
  if (section === 'repair-today') return <MechanicScheduleWorkspace view="today" />;
  if (section === 'repair-calendar') return <MechanicScheduleWorkspace view="week" />;
  if (['images', 'media', 'videos', 'views360'].includes(section)) return <ProductAssetsWorkspace section={section}/>;

  const config = resources[section];
  if (!config) return <div className="error-state card"><b>بخش پیدا نشد</b><span>کلید «{section}» در تنظیمات پنل وجود ندارد.</span></div>;
  return withWorkspace(<ResourceManager key={section} config={config} />);
}
