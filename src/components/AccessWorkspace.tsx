'use client';

import Link from 'next/link';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { resources } from '@/lib/resources';
import { ResourceManager } from './ResourceManager';
import { Permissions } from './SpecialSections';

export function AccessWorkspace({ section }: { section: 'roles' | 'permissions' }) {
  return <section className="access-workspace-panel">
    <nav className="access-workspace-nav" aria-label="مدیریت نقش و دسترسی">
      <Link href="/admin/permissions" className={section === 'permissions' ? 'active' : ''} aria-current={section === 'permissions' ? 'page' : undefined}><KeyRound/><span>تنظیم دسترسی‌ها</span></Link>
      <Link href="/admin/roles" className={section === 'roles' ? 'active' : ''} aria-current={section === 'roles' ? 'page' : undefined}><ShieldCheck/><span>تعریف نقش‌ها</span></Link>
    </nav>
    {section === 'roles' ? <ResourceManager config={resources.roles}/> : <Permissions/>}
  </section>;
}
