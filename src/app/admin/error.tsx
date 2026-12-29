'use client';

import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <section className="card error-state" role="alert" aria-live="assertive">
    <AlertTriangle size={24} aria-hidden="true" />
    <b>این بخش با خطای غیرمنتظره روبه‌رو شد</b>
    <span>اطلاعات فنی خطا برای امنیت نمایش داده نمی‌شود. دوباره تلاش کنید یا به داشبورد برگردید.</span>
    {error.digest && <small>شناسهٔ پیگیری: <bdi>{error.digest}</bdi></small>}
    <div className="toolbar">
      <button type="button" className="primary" onClick={retry}><RefreshCw size={16} />تلاش دوباره</button>
      <Link className="ghost" href="/admin/dashboard">بازگشت به داشبورد</Link>
    </div>
  </section>;
}
