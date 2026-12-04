'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import styles from './SupplierPricesWorkspace.module.css';

const endpoint = 'api/admin/diagnostics/ai';
type Settings = { enabled: boolean; model: string; prompt: string; allowedModels: string[]; providerReady: boolean; updatedAt?: string };
type Usage = { id: number; isGuest: boolean; userId?: number; model: string; outcome: string; startedAt: string; durationMs?: number };
type UsagePage = { items: Usage[]; nextBeforeId: number | null };
const dateFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
const outcomes: Record<string, string> = {
  started: 'در حال اجرا', completed: 'موفق', incomplete: 'ناتمام', timeout: 'پایان مهلت',
  unavailable: 'سرویس در دسترس نیست', cancelled: 'لغوشده',
};

export function DiagnosticAiWorkspace() {
  const [settings, setSettings] = useState<Settings>();
  const [usage, setUsage] = useState<Usage[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [usageError, setUsageError] = useState('');
  const [message, setMessage] = useState('');

  async function loadSettings() {
    setSettingsError('');
    try {
      setSettings(await api<Settings>(endpoint + '/settings'));
    } catch {
      setSettingsError('تنظیمات دریافت نشد. دسترسی ادمین و وضعیت سرویس را بررسی کنید.');
    }
  }

  async function loadUsage(beforeId: number | null = null) {
    setLoadingUsage(true);
    setUsageError('');
    try {
      const page = await api<UsagePage>(endpoint + '/usage?take=30' + (beforeId === null ? '' : '&beforeId=' + beforeId));
      setUsage(current => beforeId === null ? page.items : [...current, ...page.items]);
      setCursor(page.nextBeforeId);
    } catch {
      setUsageError('دریافت سوابق ناموفق بود. دوباره تلاش کنید.');
    } finally {
      setLoadingUsage(false);
    }
  }

  useEffect(() => {
    void loadSettings();
    void loadUsage();
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setMessage('');
    setSettingsError('');
    try {
      const { enabled, model, prompt } = settings;
      await api(endpoint + '/settings', { method: 'PUT', body: { enabled, model, prompt } });
      setMessage('تنظیمات ذخیره شد.');
      await loadSettings();
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : 'ذخیرهٔ تنظیمات ناموفق بود.');
    } finally {
      setSaving(false);
    }
  }

  return <section className={styles.workspace} dir="rtl">
    <header className={styles.hero}><div>
      <h1>هوش مصنوعی عیب‌یابی</h1>
      <p>مدل، دستور تحلیل و سوابق مصرف ۳۰ روز اخیر را مدیریت کنید.</p>
    </div></header>
    <div className={styles.panel}>
      <h2>تنظیمات تحلیل</h2>
      {settingsError && <p role="alert" className={styles.error}>{settingsError}</p>}
      {message && <p role="status">{message}</p>}
      {!settings ? <button type="button" onClick={() => void loadSettings()}>دریافت تنظیمات</button> :
        <form className={styles.workspace} onSubmit={save}>
          <p>{settings.providerReady ? 'تنظیمات ارائه‌دهنده آماده است.' : 'تنظیمات ارائه‌دهنده در سرور کامل نیست.'}</p>
          <fieldset disabled={saving} className={styles.workspace}>
            <label><input type="checkbox" checked={settings.enabled}
              disabled={!settings.providerReady && !settings.enabled}
              onChange={event => setSettings({ ...settings, enabled: event.target.checked })} /> تحلیل هوش مصنوعی فعال باشد</label>
            <label>مدل <select value={settings.model} required={settings.enabled}
              onChange={event => setSettings({ ...settings, model: event.target.value })}>
              <option value="">انتخاب مدل</option>
              {settings.model && !settings.allowedModels.includes(settings.model) && <option value={settings.model} disabled>{settings.model}</option>}
              {settings.allowedModels.map(model => <option key={model} value={model}>{model}</option>)}
            </select></label>
            <label>دستور تحلیل<textarea style={{ display: 'block', width: '100%' }} rows={9} maxLength={8000} value={settings.prompt}
              required={settings.enabled} onChange={event => setSettings({ ...settings, prompt: event.target.value })} /></label>
            <button type="submit">{saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</button>
          </fieldset>
        </form>}
    </div>
    <div className={styles.panel}>
      <div className={styles.toolbar}><h2>سوابق مصرف</h2>
        <button type="button" disabled={loadingUsage} onClick={() => void loadUsage()}>به‌روزرسانی</button>
      </div>
      {usageError && <p role="alert" className={styles.error}>{usageError}</p>}
      {usage.length ? <div className={styles.scroll}><table>
        <thead><tr>{['زمان', 'کاربر', 'مدل', 'نتیجه', 'مدت (میلی‌ثانیه)'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{usage.map(row => <tr key={row.id}>
          <td>{dateFormat.format(new Date(row.startedAt))}</td><td>{row.isGuest ? 'مهمان' : row.userId}</td>
          <td>{row.model}</td><td><span className={styles.status}>{outcomes[row.outcome] ?? row.outcome}</span></td>
          <td>{row.durationMs ?? '—'}</td>
        </tr>)}</tbody>
      </table></div> : !usageError && <p>{loadingUsage ? 'در حال دریافت سوابق…' : 'سابقه‌ای پیدا نشد.'}</p>}
      {cursor !== null && <button type="button" disabled={loadingUsage} onClick={() => void loadUsage(cursor)}>سوابق بیشتر</button>}
    </div>
  </section>;
}
