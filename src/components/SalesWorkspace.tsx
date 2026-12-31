'use client';

import Link from 'next/link';
import { resources } from '@/lib/resources';
import { OrdersManager } from './OperationsSections';
import { SupportTicketsManager } from './SupportTicketsManager';
import { ResourceManager } from './ResourceManager';
import { PriceHistoryWorkspace } from './PriceHistoryWorkspace';
import { CarrierAssignmentsWorkspace } from './CarrierAssignmentsWorkspace';
import { CartCatalog } from './CartCatalog';
import tabs from './CategoryCatalog.module.css';

type SalesSection = 'orders' | 'carrierAssignments' | 'tickets' | 'orderStatuses' | 'carts' | 'priceHistory';

export function SalesWorkspace({ section }: { section: SalesSection }) {
  if (section === 'priceHistory') return <PriceHistoryWorkspace />;
  if (section === 'carrierAssignments') return <CarrierAssignmentsWorkspace />;
  if (section === 'tickets') return <SupportTicketsManager />;
  if (section === 'carts') return <CartCatalog />;
  if (section === 'orderStatuses') return <>
    <nav className={tabs.localTabs} aria-label="بخش‌های سفارش">
      <Link href="/admin/orderStatuses" aria-current="page">چرخه وضعیت</Link>
      <Link href="/admin/orders">سفارش‌ها</Link>
    </nav>
    <ResourceManager config={resources.orderStatuses} />
  </>;
  const resource = resources[section];
  return section === 'orders' ? <OrdersManager/> : resource ? <ResourceManager key={section} config={resource}/> : null;
}
