'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Globe2, Plus, Trash2 } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import styles from './SiteSettingsWorkspace.module.css';

type Settings = Record<string, string>;
type SiteLink = { label: string; href: string };
type SettingField = { key: string; label: string; help: string; multiline?: boolean; links?: boolean; direction?: 'ltr' | 'rtl' };
type SettingsGroup = { tab: string; title: string; fields: SettingField[] };
const safeLinkTarget = (value: string) => {
  if (!value || /[\u0000-\u001f\u007f\\]/.test(value)) return false;
  if (value.startsWith('/')) {
    if (value.startsWith('//')) return false;
    try {
      const base = new URL(process.env.NEXT_PUBLIC_STORE_URL || 'https://carnix.ir');
      return new URL(value, base).origin === base.origin;
    } catch { return false; }
  }
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

function parseSiteLinks(value: string): { rows: SiteLink[]; invalid: boolean } {
  if (!value.trim()) return { rows: [], invalid: false };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return { rows: [], invalid: true };
    return {
      rows: parsed.map(row => ({ label: String(row?.label ?? ''), href: String(row?.href ?? '') })),
      invalid: parsed.some(row => !row || typeof row !== 'object' || Array.isArray(row)),
    };
  } catch { return { rows: [], invalid: true }; }
}

function SiteLinksEditor({ value, onChange, disabled, label }: { value: string; onChange: (value: string) => void; disabled: boolean; label: string }) {
  const parsed = parseSiteLinks(value);
  const update = (rows: SiteLink[]) => onChange(JSON.stringify(rows, null, 2));
  if (parsed.invalid) return <div className={styles.linkEditor}>
    <p className={styles.error} role="alert">ساختار ذخیره‌شده قابل‌خواندن نیست. JSON را اصلاح کنید تا ویرایش ردیفی فعال شود.</p>
    <textarea aria-label={`دادهٔ خام ${label}`} dir="ltr" rows={5} spellCheck={false} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
  </div>;

  return <div className={styles.linkEditor}>
    {parsed.rows.map((row, index) => <div className={styles.linkRow} key={`${index}-${row.label}`}>
      <label><span>عنوان پیوند</span><input value={row.label} disabled={disabled} placeholder="مثلاً دسته‌بندی قطعات" onChange={event => update(parsed.rows.map((item, rowIndex) => rowIndex === index ? { ...item, label: event.target.value } : item))} /></label>
      <label><span>آدرس</span><input dir="ltr" value={row.href} disabled={disabled} placeholder="/products/category یا https://..." onChange={event => update(parsed.rows.map((item, rowIndex) => rowIndex === index ? { ...item, href: event.target.value } : item))} /></label>
      <button type="button" className={styles.removeLink} disabled={disabled} onClick={() => update(parsed.rows.filter((_, rowIndex) => rowIndex !== index))} aria-label={`حذف پیوند ${row.label || index + 1}`} title="حذف پیوند"><Trash2 size={16} /></button>
    </div>)}
    {parsed.rows.length === 0 && <p className={styles.emptyLinks}>هنوز پیوندی ثبت نشده است.</p>}
    <button type="button" className={styles.addLink} disabled={disabled} onClick={() => update([...parsed.rows, { label: '', href: '' }])}><Plus size={16} />افزودن پیوند</button>
    <small>برای آدرس داخلی از یک / شروع کنید؛ آدرس بیرونی باید با https:// باشد.</small>
  </div>;
}

const settingsTabs = [
  { id: 'info', label: 'اطلاعات سایت' },
  { id: 'contact', label: 'تماس' },
  { id: 'social', label: 'شبکه‌های اجتماعی' },
  { id: 'links', label: 'پیوندها' },
  { id: 'symbols', label: 'نمادها' },
];

const groups: SettingsGroup[] = [
  { tab: 'info', title: 'هویت فروشگاه', fields: [
    { key: 'brandName', label: 'نام فروشگاه', help: 'در بخش‌های عمومی سایت استفاده می‌شود.' },
    { key: 'footerDescription', label: 'توضیح پایین سایت', help: 'متن کوتاهی که زیر نام فروشگاه در پابرگ دیده می‌شود.', multiline: true },
  ] },
  { tab: 'contact', title: 'راه‌های ارتباطی', fields: [
    { key: 'supportPhone', label: 'شمارهٔ تماس', help: 'برای پیوند تماس تلفنی استفاده می‌شود.', direction: 'ltr' },
    { key: 'supportPhoneDisplay', label: 'شمارهٔ نمایشی', help: 'همان شماره با قالب دلخواه برای نمایش به مشتری.', direction: 'ltr' },
    { key: 'whatsappNumber', label: 'شمارهٔ واتس‌اپ', help: 'شماره با کد کشور و بدون علامت + وارد شود.', direction: 'ltr' },
    { key: 'whatsappMessage', label: 'پیام آغاز واتس‌اپ', help: 'متنی که با بازکردن پیوند واتس‌اپ آماده می‌شود.' },
  ] },
  { tab: 'social', title: 'شبکه‌های اجتماعی', fields: [
    { key: 'linkedinUrl', label: 'پیوند لینکدین', help: 'آدرس کامل صفحهٔ رسمی فروشگاه.', direction: 'ltr' },
    { key: 'telegramUrl', label: 'پیوند تلگرام', help: 'آدرس کامل کانال رسمی فروشگاه.', direction: 'ltr' },
    { key: 'instagramUrl', label: 'پیوند اینستاگرام', help: 'آدرس کامل صفحهٔ رسمی فروشگاه.', direction: 'ltr' },
  ] },
  { tab: 'symbols', title: 'نمادهای اعتماد', fields: [
    { key: 'enamadImageUrl', label: 'آدرس تصویر نماد اعتماد', help: 'مسیر عمومی تصویر، مثل /images/enamad.png.', direction: 'ltr' },
  ] },
  { tab: 'links', title: 'پیوندهای پابرگ', fields: [
    { key: 'categoryLinks', label: 'پیوند دسته‌بندی‌ها', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
    { key: 'vehicleLinks', label: 'پیوند خودروها', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
    { key: 'quickLinks', label: 'پیوندهای سریع', help: 'هر ردیف باید label و href داشته باشد.', multiline: true, links: true },
  ] },
];

const emptySettings: Settings = Object.fromEntries(groups.flatMap(group => group.fields.map(field => [field.key, ''])));

export function SiteSettingsWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [values, setValues] = useState<Settings>(emptySettings);
  const [original, setOriginal] = useState<Settings>(emptySettings);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('info');
  const [footerPreview, setFooterPreview] = useState(false);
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
  useAdminUnsavedChanges('site-settings', loaded && dirty, 'تنظیمات سایت');

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !dirty) return;
    for (const field of groups.flatMap(group => group.fields).filter(item => item.links)) {
      try {
        const parsed: unknown = JSON.parse(values[field.key] || '[]');
        if (!Array.isArray(parsed) || parsed.some(row => !row || typeof row.label !== 'string' || !row.label.trim() || typeof row.href !== 'string' || !row.href.trim())) {
          throw new Error('آرایه باید شامل ردیف‌هایی با label و href باشد.');
        }
        if (parsed.some(row => !safeLinkTarget(row.href.trim()))) throw new Error('آدرس باید یک مسیر داخلی با / یا یک آدرس HTTPS باشد.');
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
    <div className="page-head"><div><div className="eyebrow">محتوا و سایت</div><h1>تنظیمات سایت</h1><p>اطلاعات عمومی و پیوندهایی را ویرایش کنید که در پابرگ و راه‌های ارتباطی فروشگاه نمایش داده می‌شوند.</p></div><button type="button" className="ghost" onClick={async () => { if (!dirty || await confirm({ title: 'بارگذاری دوبارهٔ تنظیمات', message: 'تغییرهای ذخیره‌نشده کنار گذاشته شوند؟', confirmLabel: 'بارگذاری دوباره', danger: true })) void load(); }} disabled={loading || saving}>به‌روزرسانی</button></div>
    {loading && !loaded ? <div className="card loading" role="status"><i/><span>در حال دریافت تنظیمات سایت…</span></div> : error && !loaded ? <div className="card error-state" role="alert"><b>دریافت تنظیمات ناموفق بود</b><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : <form className={styles.form} onSubmit={event => void save(event)}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <nav className={styles.tabs} aria-label="بخش تنظیمات سایت">{settingsTabs.map(tab => <button key={tab.id} type="button" className={activeTab === tab.id ? styles.activeTab : ''} aria-current={activeTab === tab.id ? 'page' : undefined} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}</nav>
      {groups.filter(group => group.tab === activeTab).map(group => <section className={`card ${styles.group}`} key={group.title}><header><h2>{group.title}</h2></header><div className={styles.grid}>{group.fields.map(field => field.links
        ? <div className={`${styles.linkField} ${styles.wide}`} key={field.key}><span className={styles.fieldLabel}>{field.label}</span><SiteLinksEditor label={field.label} value={values[field.key] ?? ''} disabled={saving} onChange={value => setValues(current => ({ ...current, [field.key]: value }))} /><small>{field.help}</small></div>
        : <label key={field.key}><span>{field.label}</span>{field.multiline ? <textarea dir={field.direction ?? 'rtl'} rows={3} value={values[field.key] ?? ''} disabled={saving} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))} /> : <input dir={field.direction ?? 'rtl'} value={values[field.key] ?? ''} disabled={saving} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))} />}<small>{field.help}</small></label>)}</div></section>)}
      <div className={styles.actions}><span role="status">{dirty ? 'تغییر ذخیره‌نشده دارید.' : 'همهٔ تغییرها ذخیره شده‌اند.'}</span><div><button type="button" className="ghost" onClick={() => setFooterPreview(true)}><Eye size={15}/>پیش‌نمایش پابرگ</button><button className="primary" type="submit" disabled={saving || !dirty}>{saving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}</button></div></div>
    </form>}
    {footerPreview && <div className={styles.previewBackdrop} role="presentation" onClick={event => { if (event.currentTarget === event.target && !saving) setFooterPreview(false); }}><section className={styles.previewDialog} role="dialog" aria-modal="true" aria-labelledby="footer-preview-title"><header><span><Eye size={16}/>پیش‌نمایش پابرگ</span><button type="button" aria-label="بستن پیش‌نمایش" onClick={() => setFooterPreview(false)}>×</button></header><div className={styles.footerPreview}><section className={styles.brandPreview}><span className={styles.brandMark}><Globe2 size={20}/></span><div><h2 id="footer-preview-title">{values.brandName || 'نام فروشگاه'}</h2><p>{values.footerDescription || 'معرفی کوتاه فروشگاه در اینجا نمایش داده می‌شود.'}</p></div></section><section><b>تماس</b><p>شماره تماس: <span dir="ltr">{values.supportPhoneDisplay || values.supportPhone || 'شماره تماس ثبت نشده'}</span></p><p>واتس‌اپ: <span dir="ltr">{values.whatsappNumber || 'شماره واتس‌اپ ثبت نشده'}</span></p></section><section><b>پیوندها</b><div>{(['categoryLinks','vehicleLinks','quickLinks'] as const).flatMap(key => parseSiteLinks(values[key] || '[]').rows).map((row,index) => <span key={`${row.label}-${index}`}>{row.label || 'پیوند'}</span>)}</div></section><section className={styles.socialPreview}><b>شبکه‌های اجتماعی</b><div>{(['linkedinUrl','telegramUrl','instagramUrl'] as const).filter(key => values[key]).map(key => <span key={key}>{key.replace('Url','')}</span>)}</div></section></div><footer><small>تغییرات تا زمان ذخیره در سایت نمایش داده نمی‌شوند.</small><button type="button" className="ghost" onClick={() => setFooterPreview(false)}>بازگشت به ویرایش</button></footer></section></div>}
  </>;
}
