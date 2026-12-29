'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, unwrapData } from '@/lib/api';
import { useToast } from './Toast';
import styles from './SiteSettingsWorkspace.module.css';

type Settings = Record<string, string>;
type SettingField = { key: string; label: string; help: string; multiline?: boolean; links?: boolean; direction?: 'ltr' | 'rtl' };

const groups: { title: string; fields: SettingField[] }[] = [
  { title: 'هویت و توضیح فروشگاه', fields: [
    { key: 'brandName', label: 'نام فروشگاه', help: 'در بخش‌های عمومی سایت استفاده می‌شود.' },
    { key: 'footerDescription', label: 'توضیح پایین سایت', help: 'متن کوتاهی که زیر نام فروشگاه در پابرگ دیده می‌شود.', multiline: true },
  ] },
  { title: 'راه‌های ارتباطی', fields: [
    { key: 'supportPhone', label: 'شمارهٔ تماس', help: 'برای پیوند تماس تلفنی استفاده می‌شود.', direction: 'ltr' },
    { key: 'supportPhoneDisplay', label: 'شمارهٔ نمایشی', help: 'همان شماره با قالب دلخواه برای نمایش به مشتری.', direction: 'ltr' },
    { key: 'whatsappNumber', label: 'شمارهٔ واتس‌اپ', help: 'شماره با کد کشور و بدون علامت + وارد شود.', direction: 'ltr' },
    { key: 'whatsappMessage', label: 'پیام آغاز واتس‌اپ', help: 'متنی که با بازکردن پیوند واتس‌اپ آماده می‌شود.' },
    { key: 'linkedinUrl', label: 'پیوند لینکدین', help: 'آدرس کامل صفحهٔ رسمی فروشگاه.', direction: 'ltr' },
    { key: 'telegramUrl', label: 'پیوند تلگرام', help: 'آدرس کامل کانال رسمی فروشگاه.', direction: 'ltr' },
    { key: 'instagramUrl', label: 'پیوند اینستاگرام', help: 'آدرس کامل صفحهٔ رسمی فروشگاه.', direction: 'ltr' },
    { key: 'enamadImageUrl', label: 'آدرس تصویر نماد اعتماد', help: 'مسیر عمومی تصویر، مثل /images/enamad.png.', direction: 'ltr' },
  ] },
  { title: 'پیوندهای پابرگ', fields: [
    { key: 'categoryLinks', label: 'پیوند دسته‌بندی‌ها', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
    { key: 'vehicleLinks', label: 'پیوند خودروها', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
    { key: 'quickLinks', label: 'پیوندهای سریع', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
  ] },
];

const emptySettings: Settings = Object.fromEntries(groups.flatMap(group => group.fields.map(field => [field.key, ''])));

export function SiteSettingsWorkspace() {
  const { show } = useToast();
  const [values, setValues] = useState<Settings>(emptySettings);
  const [original, setOriginal] = useState<Settings>(emptySettings);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    setError('');
    try {
      const data = (unwrapData(await api('api/site-settings')) ?? {}) as Settings;
      if (request !== requestSequence.current) return;
      const next = Object.fromEntries(Object.keys(emptySettings).map(key => [key, String(data[key] ?? '')]));
      setValues(next);
      setOriginal(next);
      setLoaded(true);
    } catch (cause) {
      if (request !== requestSequence.current) return;
      setError(cause instanceof Error ? cause.message : 'دریافت تنظیمات سایت ناموفق بود.');
    } finally { if (request === requestSequence.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dirty = Object.keys(values).some(key => values[key] !== original[key]);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !dirty) return;
    for (const field of groups.flatMap(group => group.fields).filter(item => item.links)) {
      try {
        const parsed: unknown = JSON.parse(values[field.key] || '[]');
        if (!Array.isArray(parsed) || parsed.some(row => !row || typeof row.label !== 'string' || typeof row.href !== 'string')) {
          throw new Error('آرایه باید شامل ردیف‌هایی با label و href باشد.');
        }
      } catch (cause) {
        show(`${field.label}: ${cause instanceof Error ? cause.message : 'JSON معتبر نیست.'}`, 'error');
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      await api('api/site-settings', { method: 'PUT', body: values });
      setOriginal(values);
      show('تنظیمات سایت ذخیره شد.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'ذخیرهٔ تنظیمات سایت ناموفق بود.';
      setError(message);
      show(message, 'error');
    } finally { setSaving(false); }
  };

  return <>
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>تنظیمات سایت</h1><p>اطلاعات عمومی و پیوندهایی را ویرایش کنید که در پابرگ و راه‌های ارتباطی فروشگاه نمایش داده می‌شوند.</p></div><button type="button" className="ghost" onClick={() => { if (!dirty || window.confirm('تغییرهای ذخیره‌نشده کنار گذاشته شوند؟')) void load(); }} disabled={loading || saving}>به‌روزرسانی</button></div>
    {loading && !loaded ? <div className="card loading" role="status"><i/><span>در حال دریافت تنظیمات سایت…</span></div> : error && !loaded ? <div className="card error-state" role="alert"><b>دریافت تنظیمات ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : <form className={styles.form} onSubmit={event => void save(event)}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {groups.map(group => <section className={`card ${styles.group}`} key={group.title}><header><h2>{group.title}</h2></header><div className={styles.grid}>{group.fields.map(field => <label className={field.links ? styles.wide : ''} key={field.key}><span>{field.label}</span>{field.multiline ? <textarea dir={field.direction ?? (field.links ? 'ltr' : 'rtl')} rows={field.links ? 5 : 3} spellCheck={false} value={values[field.key] ?? ''} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))} /> : <input dir={field.direction ?? 'rtl'} value={values[field.key] ?? ''} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))} /> }<small>{field.help}{field.links && ' نمونه: [{"label":"دسته","href":"/products/category"}]'}</small></label>)}</div></section>)}
      <div className={styles.actions}><span role="status">{dirty ? 'تغییر ذخیره‌نشده دارید.' : 'همهٔ تغییرها ذخیره شده‌اند.'}</span><button className="primary" type="submit" disabled={saving || !dirty}>{saving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}</button></div>
    </form>}
  </>;
}
