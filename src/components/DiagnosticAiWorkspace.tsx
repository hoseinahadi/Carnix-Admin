'use client';

import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { useAdminUnsavedChanges } from './AdminUnsavedChanges';
import formStyles from './DiagnosticAiWorkspace.module.css';
import styles from './SupplierPricesWorkspace.module.css';

const endpoint = 'api/admin/diagnostics/ai';
type Model = { id: string; inputPrice: number | null; outputPrice: number | null; isFree: boolean; provider?: string | null };
type Settings = {
  enabled: boolean; model: string; prompt: string; providerName: string; providerEndpoint: string;
  apiKeyConfigured: boolean; providerReady: boolean; allowedModels?: string[]; readinessIssues?: string[]; updatedAt?: string;
};
type Usage = { id: number; isGuest: boolean; userId?: number; model: string; outcome: string; startedAt: string; durationMs?: number; inputTokens?: number | null; outputTokens?: number | null; reservedMicros?: number };
type UsagePage = { items: Usage[]; nextBeforeId: number | null };
type Limits = { guestWindow:number;memberWindow:number;guestDaily:number;memberDaily:number;concurrent:number;siteMinute:number;siteDaily:number;challengeAfter:number;networkWindow:number;budgetMicros:number;requestMicros:number };
type LimitsSnapshot = { limits: Limits; usage: null | { attempts:number;completed:number;failed:number;averageMs:number|null;recent:number;input:number;output:number;tokenReports:number;reserved:number }; model:string;day:string;challengeReady:boolean;proxyConfigured:boolean };
type AiTab = 'models' | 'prompt' | 'usage';
const dateFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
const dayFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle:'long', timeZone:'UTC' });
const outcomes: Record<string, string> = {
  started: 'در حال اجرا', completed: 'موفق', incomplete: 'ناتمام', timeout: 'پایان مهلت',
  unavailable: 'سرویس در دسترس نیست', cancelled: 'لغوشده', insufficient_input:'ورودی ناکافی',
};
const providers = [
  { id: 'huggingface', name: 'Hugging Face', endpoint: 'https://router.huggingface.co/v1' },
  { id: 'gapgpt', name: 'گپ‌جی‌پی‌تی', endpoint: 'https://api.gapgpt.ir/v1' },
  { id: 'hibana', name: 'هیبانا', endpoint: 'https://api-ai.hibanacloud.ir/v1' },
  { id: 'hooshi', name: 'هوشی', endpoint: 'https://api.hooshi.ai/v1' },
  { id: 'hooshgar', name: 'هوشگر', endpoint: 'https://api.hooshgar.ir/v1' },
  { id: 'darvareh', name: 'درواره', endpoint: 'https://api.darvareh.ir/v1' },
  { id: 'novin', name: 'نوین‌کلاود', endpoint: 'https://iapi.novin.cloud/v1' },
  { id: 'hormouz', name: 'هرمز AI', endpoint: 'https://api.hormouz.net/v1' },
  { id: 'netarz', name: 'نت‌ارز', endpoint: 'https://netarz.ir/api/ai/v1' },
  { id: 'custom', name: 'سرویس‌دهندهٔ دیگر', endpoint: '' },
];
const modelPageSize = 15;
const money = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 8 });
const dollars = (micros: number) => `${money.format(micros / 1_000_000)} دلار`;
const defaultLimits: Limits = { guestWindow:3,memberWindow:6,guestDaily:10,memberDaily:30,concurrent:4,siteMinute:20,siteDaily:500,challengeAfter:12,networkWindow:60,budgetMicros:0,requestMicros:0 };
const limitFields: Array<{key:keyof Limits;label:string;min:number;max:number;hint:string}> = [
  {key:'guestWindow',label:'تلاش مهمان در ۱۰ دقیقه',min:1,max:100,hint:'به‌ازای شناسهٔ مرورگر مهمان.'},
  {key:'memberWindow',label:'تلاش عضو در ۱۰ دقیقه',min:1,max:100,hint:'به‌ازای حساب کاربری.'},
  {key:'guestDaily',label:'تحلیل موفق روزانهٔ مهمان',min:1,max:10000,hint:'حداقل باید به اندازهٔ سقف ۱۰ دقیقهٔ مهمان باشد.'},
  {key:'memberDaily',label:'تحلیل موفق روزانهٔ عضو',min:1,max:10000,hint:'حداقل باید به اندازهٔ سقف ۱۰ دقیقهٔ عضو باشد.'},
  {key:'concurrent',label:'تحلیل هم‌زمان',min:1,max:100,hint:'درخواست‌های فعال کل سرویس.'},
  {key:'siteMinute',label:'تلاش کل سایت در ۶۰ ثانیه',min:1,max:1000,hint:'حداقل باید به اندازهٔ تحلیل هم‌زمان باشد.'},
  {key:'siteDaily',label:'تلاش کل سایت در روز UTC',min:1,max:100000,hint:'از ساعت ۰۰:۰۰ UTC محاسبه می‌شود.'},
  {key:'challengeAfter',label:'آستانهٔ نمایش کپچا',min:1,max:10000,hint:'برای مهمان و شبکه در بازهٔ ۱۰ دقیقه.'},
  {key:'networkWindow',label:'حد درخواست مهمان از یک شبکه',min:1,max:10000,hint:'باید از آستانهٔ کپچا کمتر نباشد.'},
  {key:'budgetMicros',label:'بودجهٔ روزانه (یک‌میلیونیم دلار)',min:0,max:1_000_000_000_000,hint:'صفر یعنی کنترل بودجه غیرفعال است.'},
  {key:'requestMicros',label:'رزرو هر درخواست (یک‌میلیونیم دلار)',min:0,max:1_000_000_000,hint:'با بودجهٔ فعال باید مثبت و حداکثر برابر بودجه باشد.'},
];

export function DiagnosticAiWorkspace() {
  const [settings, setSettings] = useState<Settings>({ enabled: false, model: '', prompt: '', providerName: '', providerEndpoint: '', apiKeyConfigured: false, providerReady: false });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const settingsRequestInFlight = useRef(false);
  const [savedSettings, setSavedSettings] = useState<Settings | null>(null);
  const [savedConnection, setSavedConnection] = useState<{ providerName: string; providerEndpoint: string }>();
  const [usage, setUsage] = useState<Usage[]>([]);
  const [limitsSnapshot, setLimitsSnapshot] = useState<LimitsSnapshot | null>(null);
  const [limitsForm, setLimitsForm] = useState<Limits>(defaultLimits);
  const [limitsError, setLimitsError] = useState('');
  const [limitsMessage, setLimitsMessage] = useState('');
  const [loadingLimits, setLoadingLimits] = useState(true);
  const [savingLimits, setSavingLimits] = useState(false);
  const [models, setModels] = useState<Model[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [modelPage, setModelPage] = useState(1);
  const [freeOnly, setFreeOnly] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [saving, setSaving] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<AiTab>('models');
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [connectionNotice, setConnectionNotice] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [usageError, setUsageError] = useState('');
  const [message, setMessage] = useState('');
  const connectionDialogRef = useDialogFocus<HTMLDivElement>(connectionOpen, () => setConnectionOpen(false));
  const visibleModels = settings?.providerName === 'huggingface' && freeOnly ? models.filter(model => model.isFree) : models;
  const modelQuery = modelSearch.trim().toLowerCase();
  const matchingModels = visibleModels.filter(model =>
    !modelQuery || model.id.toLowerCase().includes(modelQuery) || model.provider?.toLowerCase().includes(modelQuery));
  const modelPageCount = Math.max(1, Math.ceil(matchingModels.length / modelPageSize));
  const currentModelPage = Math.min(modelPage, modelPageCount);
  const modelPageStart = (currentModelPage - 1) * modelPageSize;
  const pageModels = matchingModels.slice(modelPageStart, modelPageStart + modelPageSize);
  const todayUsage = limitsSnapshot?.usage ?? null;
  const inFlightToday = todayUsage ? Math.max(0, todayUsage.attempts - todayUsage.completed - todayUsage.failed) : 0;
  const usageWarnings = limitsSnapshot && todayUsage ? [
    ...(limitsSnapshot.limits.siteDaily > 0 && todayUsage.attempts >= limitsSnapshot.limits.siteDaily * 0.8
      ? ['مصرف روزانهٔ سایت به ۸۰٪ سقف تنظیم‌شده رسیده است.'] : []),
    ...(limitsSnapshot.limits.siteMinute > 0 && todayUsage.recent >= limitsSnapshot.limits.siteMinute * 0.8
      ? ['تعداد درخواست‌های ۶۰ ثانیهٔ اخیر به ۸۰٪ سقف دقیقه‌ای رسیده است.'] : []),
    ...(limitsSnapshot.limits.budgetMicros > 0 && todayUsage.reserved >= limitsSnapshot.limits.budgetMicros * 0.8
      ? ['مبلغ رزروشدهٔ امروز به ۸۰٪ بودجهٔ روزانه رسیده است.'] : []),
  ] : [];
  const sameSavedConnection = !!settings && !!savedConnection && settings.providerName === savedConnection.providerName &&
    settings.providerEndpoint.trim().replace(/\/+$/, '').toLowerCase() === savedConnection.providerEndpoint.trim().replace(/\/+$/, '').toLowerCase();
  const dirty = settingsLoaded && !!savedSettings && (
    settings.enabled !== savedSettings.enabled || settings.model !== savedSettings.model ||
    settings.prompt !== savedSettings.prompt || settings.providerName !== savedSettings.providerName ||
    settings.providerEndpoint !== savedSettings.providerEndpoint || apiKey.length > 0 || clearApiKey
  );
  const modelAllowed = (model: string) => !settings.allowedModels?.length ||
    settings.allowedModels.some(allowed => allowed.toLowerCase() === model.toLowerCase());
  useAdminUnsavedChanges('diagnostic-ai', dirty, 'تنظیمات هوش مصنوعی عیب‌یابی');

  async function loadSettings() {
    if (settingsRequestInFlight.current) return;
    settingsRequestInFlight.current = true;
    setLoadingSettings(true);
    setSettingsError('');
    try {
      const result = unwrapData(await api<Settings | { data?: Settings; result?: Settings }>(endpoint + '/settings')) as Settings;
      if (!result || typeof result !== 'object' || typeof result.providerEndpoint !== 'string') {
        throw new Error('ساختار پاسخ تنظیمات قابل‌خواندن نیست.');
      }
      setSettings(result);
      setSavedSettings(result);
      setSettingsLoaded(true);
      setPromptExpanded(true);
      setSavedConnection({ providerName: result.providerName, providerEndpoint: result.providerEndpoint });
    }
    catch (error) {
      const status = (error as { status?: number }).status;
      setSettingsError(status === 401 || status === 403
        ? `دسترسی به تنظیمات تأیید نشد (HTTP ${status}). نشست و دسترسی ادمین را بررسی کنید.`
        : `دریافت تنظیمات ناموفق بود${status ? ` (HTTP ${status})` : ''}. دوباره تلاش کنید.`);
    } finally {
      settingsRequestInFlight.current = false;
      setLoadingSettings(false);
    }
  }

  async function loadUsage(beforeId: number | null = null) {
    setLoadingUsage(true); setUsageError('');
    try {
      const page = unwrapData(await api<UsagePage | { data?: UsagePage; result?: UsagePage }>(endpoint + '/usage?take=30' + (beforeId === null ? '' : '&beforeId=' + beforeId))) as UsagePage;
      if (!Array.isArray(page?.items)) throw new Error('ساختار پاسخ سوابق قابل‌خواندن نیست.');
      setUsage(current => beforeId === null ? page.items : [...current, ...page.items]); setCursor(page.nextBeforeId);
    } catch (error) {
      const status = (error as { status?: number }).status;
      setUsageError(status === 401
        ? 'نشست منقضی شده است؛ دوباره وارد شوید.'
        : status === 403
          ? 'حساب شما اجازهٔ دیدن سوابق مصرف را ندارد.'
          : `دریافت سوابق ناموفق بود${status ? ` (HTTP ${status})` : ''}. دوباره تلاش کنید.`);
    }
    finally { setLoadingUsage(false); }
  }

  async function loadLimits() {
    setLoadingLimits(true); setLimitsError('');
    try {
      const result = unwrapData(await api<LimitsSnapshot | { data?: LimitsSnapshot; result?: LimitsSnapshot }>(endpoint + '/limits')) as LimitsSnapshot;
      if (!result?.limits || typeof result.limits !== 'object') throw new Error('ساختار پاسخ سهمیه‌ها قابل‌خواندن نیست.');
      setLimitsSnapshot(result); setLimitsForm(result.limits);
    } catch (error) {
      const status = (error as {status?:number}).status;
      setLimitsError(status === 401 || status === 403 ? `دسترسی به سهمیه‌ها تأیید نشد (HTTP ${status}). نشست یا نقش ادمین را بررسی کنید.` : `دریافت سهمیه‌ها ناموفق بود${status ? ` (HTTP ${status})` : ''}. فرم با پیش‌فرض ذخیره نمی‌شود.`);
    } finally { setLoadingLimits(false); }
  }

  async function saveLimits(event: React.FormEvent) {
    event.preventDefault(); if (!limitsSnapshot || savingLimits) return;
    setSavingLimits(true); setLimitsError(''); setLimitsMessage('');
    try {
      await api(endpoint + '/limits', {method:'PUT', body:limitsForm});
      setLimitsMessage('سهمیه‌ها ذخیره شدند؛ اطلاعات تازه از سرور دریافت شد.');
      await loadLimits(); await loadSettings();
    } catch (error) {
      const status = (error as {status?:number}).status;
      const detail = error instanceof Error ? error.message : '';
      setLimitsError(status === 401 ? 'نشست منقضی شده است؛ دوباره وارد شوید.' : status === 403 ? 'حساب شما اجازهٔ تغییر سهمیه‌ها را ندارد.' : status === 400 ? detail || 'یکی از مقدارها با محدودهٔ مجاز سازگار نیست.' : `ذخیرهٔ سهمیه‌ها ناموفق بود${status ? ` (HTTP ${status})` : ''}.`);
    } finally { setSavingLimits(false); }
  }

  useEffect(() => { void loadSettings(); void loadUsage(); void loadLimits(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function selectProvider(providerName: string) {
    const selected = providers.find(provider => provider.id === providerName);
    if (!selected || !settings) return;
    const next = { ...settings, providerName, providerEndpoint: selected.endpoint, model: '' };
    setSettings(next);
    setApiKey(''); setClearApiKey(false);
    setFreeOnly(providerName === 'huggingface');
    setModels([]); setModelsLoaded(false); setModelSearch(''); setModelPage(1); setMessage(''); setSettingsError('');
    setConnectionNotice('');
  }

  async function loadModels(connection = settings, key = apiKey, useSavedKey = !apiKey && settings.apiKeyConfigured && sameSavedConnection) {
    if (!settings || loadingModels) return;
    setLoadingModels(true); setSettingsError(''); setMessage('');
    try {
      const result = unwrapData(await api<{ models: Model[] } | { data?: { models: Model[] }; result?: { models: Model[] } }>(endpoint + '/models', { method: 'POST', body: {
        providerEndpoint: connection.providerEndpoint, apiKey: key, useSavedKey,
      } })) as { models: Model[] };
      if (!Array.isArray(result?.models)) throw new Error('پاسخ سرویس فهرست مدل قابل‌خواندن نیست. آدرس پایه و کلید API را بررسی کنید.');
      setModels(result.models);
      setModelsLoaded(true);
      setModelPage(1);
      setMessage(`${result.models.length.toLocaleString('fa-IR')} مدل از سرویس‌دهنده دریافت شد.`);
    } catch (error) {
      const detail = error as { message?: string; data?: { code?: string } };
      setSettingsError(detail.message || 'دریافت فهرست مدل‌ها ناموفق بود.');
      if (!key && !useSavedKey && detail.data?.code === 'provider_api_key_required') {
        setConnectionNotice('این سرویس برای نمایش مدل‌ها کلید می‌خواهد. کلید API را وارد کنید تا فهرست بارگیری شود.');
        setConnectionOpen(true);
      }
    }
    finally { setLoadingModels(false); }
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (!settingsLoaded || saving) return;
    if (settings.enabled && !settings.model) {
      setSettingsError('برای فعال‌کردن تحلیل، یک مدل از جدول انتخاب کنید.');
      return;
    }
    if (settings.enabled && !apiKey && !(settings.apiKeyConfigured && sameSavedConnection)) {
      setSettingsError('برای فعال‌کردن تحلیل، کلید API همین سرویس‌دهنده را وارد و اتصال را ذخیره کنید.');
      setConnectionNotice('مدل انتخاب شده، اما برای فعال‌سازی تحلیل کلید API همین سرویس لازم است.');
      setConnectionOpen(true);
      return;
    }
    if (settings.model && !modelAllowed(settings.model)) {
      setSettingsError('مدل انتخاب‌شده در فهرست مجاز بک‌اند نیست. از مدل‌های مجاز انتخاب کنید.');
      return;
    }
    setSaving(true); setMessage(''); setSettingsError('');
    try {
      await api(endpoint + '/settings', { method: 'PUT', body: {
        enabled: clearApiKey ? false : settings.enabled, model: settings.model, prompt: settings.prompt,
        providerName: settings.providerName, providerEndpoint: settings.providerEndpoint,
        apiKey, clearApiKey: clearApiKey || (!apiKey && settings.apiKeyConfigured && !sameSavedConnection),
      } });
      setApiKey(''); setClearApiKey(false); setMessage('تنظیمات ذخیره شد. کلید API فقط به‌صورت رمز‌شده در بک‌اند نگهداری می‌شود.');
      await loadSettings();
    } catch (error) { setSettingsError(error instanceof Error ? error.message : 'ذخیرهٔ تنظیمات ناموفق بود.'); }
    finally { setSaving(false); }
  }

  return <section className={`${styles.workspace} ${formStyles.page}`} dir="rtl">
    <section className={formStyles.usageSummary} aria-label="خلاصهٔ مصرف امروز">
      <header className={formStyles.summaryHeading}><div><h2>مصرف امروز</h2><p>{limitsSnapshot ? dayFormat.format(new Date(limitsSnapshot.day)) + ' · روز بر اساس UTC' : 'آمار درخواست‌های پذیرفته‌شده'}</p></div><button type="button" disabled={loadingLimits} onClick={() => void loadLimits()}>بازخوانی</button></header>
      {limitsError && <p role="alert" className={formStyles.error}>{limitsError}</p>}
      {loadingLimits && !limitsSnapshot ? <p role="status">در حال دریافت آمار مصرف…</p> : limitsSnapshot && !todayUsage ? <p role="status">امروز هنوز درخواستی ثبت نشده است.</p> : todayUsage && <>
        <div className={formStyles.usageSummaryGrid}>
          <article><span>تلاش پذیرفته‌شده</span><b>{todayUsage.attempts.toLocaleString('fa-IR')}</b><small>{todayUsage.recent.toLocaleString('fa-IR')} در ۶۰ ثانیهٔ اخیر</small></article>
          <article><span>تحلیل موفق</span><b>{todayUsage.completed.toLocaleString('fa-IR')}</b><small>در حال اجرا: {inFlightToday.toLocaleString('fa-IR')}</small></article>
          <article><span>ناموفق یا ناتمام</span><b>{todayUsage.failed.toLocaleString('fa-IR')}</b><small>میانگین زمان: {todayUsage.averageMs == null ? '—' : `${todayUsage.averageMs.toLocaleString('fa-IR')} میلی‌ثانیه`}</small></article>
          <article><span>توکن ورودی / خروجی</span><b>{todayUsage.input.toLocaleString('fa-IR')} / {todayUsage.output.toLocaleString('fa-IR')}</b><small>{todayUsage.tokenReports < todayUsage.completed ? 'گزارش ناقص' : `${todayUsage.tokenReports.toLocaleString('fa-IR')} گزارش توکن`}</small></article>
          <article><span>مبلغ رزروشده</span><b>{dollars(todayUsage.reserved)}</b><small>{limitsSnapshot?.limits.budgetMicros ? `از ${dollars(limitsSnapshot.limits.budgetMicros)} بودجهٔ روزانه` : 'کنترل بودجه غیرفعال است'}</small></article>
        </div>
        {!!usageWarnings.length && <ul className={formStyles.usageWarnings} aria-label="هشدارهای مصرف">{usageWarnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      </>}
    </section>
    <section className={formStyles.savedConnection} aria-label="وضعیت تنظیمات هوش مصنوعی">
      <header><div><strong>تنظیمات ذخیره‌شده</strong><span className={savedSettings?.providerReady ? formStyles.readyBadge : formStyles.notReadyBadge}>{savedSettings?.enabled ? 'تحلیل فعال' : 'تحلیل غیرفعال'}</span></div><span>{savedSettings?.providerReady ? 'پیش‌نیازهای پیکربندی کامل‌اند' : savedSettings ? 'نیازمند بررسی تنظیمات' : loadingSettings ? 'در حال دریافت تنظیمات…' : 'تنظیمات دریافت نشد'}</span></header>
      <div className={formStyles.savedConnectionGrid}><div><small>سرویس‌دهنده</small><b>{providers.find(item => item.id === savedSettings?.providerName)?.name || savedSettings?.providerName || 'انتخاب نشده'}</b></div><div><small>مدل تحلیل</small><bdi>{savedSettings?.model || 'انتخاب نشده'}</bdi></div><div><small>کلید API</small><b>{savedSettings?.apiKeyConfigured ? 'ثبت شده' : 'ثبت نشده'}</b></div><button type="button" disabled={!settingsLoaded || saving} onClick={() => setConnectionOpen(true)}>تنظیم اتصال <Pencil size={15}/></button></div>
      {!!savedSettings?.readinessIssues?.length && <ul className={formStyles.savedIssues} aria-label="پیش‌نیازهای تحلیل">{savedSettings.readinessIssues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
    </section>
    <nav className={formStyles.tabs} role="tablist" aria-label="بخش‌های هوش مصنوعی عیب‌یابی">
      {([['models', 'مدل‌ها و قیمت‌ها'], ['prompt', 'دستور تحلیل'], ['usage', 'سوابق مصرف']] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? formStyles.activeTab : ''} onClick={() => { setActiveTab(id); if (id === 'prompt') setPromptExpanded(true); }}>{label}</button>)}
    </nav>
    <div className={styles.panel}>
      <h2>{activeTab === 'models' ? 'مدل‌ها و قیمت‌ها' : activeTab === 'prompt' ? 'دستور تحلیل' : 'سوابق مصرف'}</h2>
      {settingsError && <p role="alert" className={styles.error}>{settingsError}</p>}
      {message && <p role="status">{message}</p>}
      {!settingsLoaded && <p role="status">{loadingSettings
        ? 'در حال دریافت تنظیمات ذخیره‌شده…'
        : 'تنظیمات ذخیره‌شده هنوز دریافت نشده‌اند؛ پس از دریافت می‌توانید آن‌ها را ویرایش کنید.'}</p>}
      {!settingsLoaded && <button type="button" disabled={loadingSettings || loadingModels} onClick={() => void loadSettings()}>
        {loadingSettings ? 'در حال دریافت تنظیمات…' : 'دریافت دوبارهٔ تنظیمات ذخیره‌شده'}
      </button>}
      {activeTab !== 'usage' &&
        <form className={formStyles.form} onSubmit={save}>
          <p>{settingsLoaded ? savedSettings?.providerReady
            ? 'پیش‌نیازهای پیکربندی ثبت شده‌اند؛ این وضعیت اتصال زنده به سرویس‌دهنده را تأیید نمی‌کند.'
            : 'پیش‌نیازهای تنظیمات ذخیره‌شده را بررسی کنید.' : 'در انتظار دریافت تنظیمات ذخیره‌شده.'}</p>
          {dirty && <p className={formStyles.unsaved} role="status">تغییرات هنوز ذخیره نشده‌اند؛ وضعیت آمادگی مربوط به تنظیمات ذخیره‌شده است.</p>}
          {!!savedSettings?.readinessIssues?.length && <ul aria-label="پیش‌نیازهای تحلیل">
            {savedSettings.readinessIssues.map(issue => <li key={issue}>{issue}</li>)}
          </ul>}
          <fieldset disabled={!settingsLoaded || saving || loadingModels} className={formStyles.fields}>
            {activeTab === 'models' && <>
            <div className={styles.toolbar}>
              <button type="button" disabled={loadingModels || !settings.providerEndpoint} onClick={() => void loadModels()}>
                {loadingModels ? 'در حال دریافت مدل‌ها…' : 'بارگذاری مدل‌ها از سرویس‌دهنده'}
              </button>
              {settings.providerName === 'huggingface' && <><label className={formStyles.toggle}><input type="checkbox" checked={freeOnly} onChange={event => { setFreeOnly(event.target.checked); setModelPage(1); }} /> فقط مسیرهای رایگان Hugging Face</label>
                <small>رایگان بودن فقط وقتی نمایش داده می‌شود که API همان مسیر را رایگان علامت بزند؛ قیمت‌ها و ارائه‌دهنده ممکن است تغییر کنند.</small></>}
            </div>
            <div className={formStyles.modelBrowser}>
              <p>مدل انتخاب‌شده: <bdi>{settings.model || 'هنوز انتخاب نشده'}</bdi></p>
              {!!settings.allowedModels?.length && <p role="note">فقط مدل‌های مجازشده در بک‌اند قابل انتخاب‌اند ({settings.allowedModels.length.toLocaleString('fa-IR')} مدل).</p>}
              {settings.model && !modelAllowed(settings.model) && <p role="alert" className={formStyles.warning}>مدل ذخیره‌شده در فهرست مجاز فعلی بک‌اند نیست؛ برای فعال‌سازی یک مدل مجاز انتخاب کنید.</p>}
              {!modelsLoaded && !loadingModels && settings.providerEndpoint && <p role="status">{settings.apiKeyConfigured && sameSavedConnection
                ? 'برای دیدن مدل‌های همین سرویس، «بارگذاری مدل‌ها از سرویس‌دهنده» را بزنید؛ از کلید ذخیره‌شده استفاده می‌شود.'
                : 'اول «بارگذاری مدل‌ها از سرویس‌دهنده» را بزنید. اگر سرویس برای فهرست مدل‌ها کلید بخواهد، کادر کلید را بعد از این مرحله باز می‌کنیم.'}</p>}
              {modelsLoaded && models.length === 0 && <p role="status">سرویس‌دهنده فهرست مدلی برنگرداند. کلید و آدرس پایه را بررسی کنید و دوباره بارگذاری کنید.</p>}
              {models.length > 0 && <>
                <label>جست‌وجوی مدل<input type="search" dir="auto" value={modelSearch} placeholder="نام مدل یا ارائه‌دهنده"
                  onChange={event => { setModelSearch(event.target.value); setModelPage(1); }} /></label>
                {pageModels.length > 0 ? <>
                  <div className={styles.scroll}>
                    <table>
                      <thead><tr><th>مدل</th><th>{settings.providerName === 'huggingface' ? 'هزینهٔ ورودی (دلار / ۱M توکن)' : 'قیمت ورودی (طبق API)'}</th><th>{settings.providerName === 'huggingface' ? 'هزینهٔ خروجی (دلار / ۱M توکن)' : 'قیمت خروجی (طبق API)'}</th><th>وضعیت قیمت</th></tr></thead>
                      <tbody>{pageModels.map(model => {
                        const selected = settings.model === model.id;
                        const allowed = modelAllowed(model.id);
                        const select = () => {
                          setSettings(current => ({ ...current, model: model.id }));
                          if (!apiKey && !(settings.apiKeyConfigured && sameSavedConnection)) {
                            setConnectionNotice('مدل انتخاب شد. برای اتصال تحلیل، کلید API همین سرویس‌دهنده را وارد کنید.');
                            setConnectionOpen(true);
                          }
                        };
                        return <tr key={model.id} className={selected ? formStyles.selectedModel : undefined}>
                          <td data-label="مدل"><button type="button" className={formStyles.modelButton} aria-pressed={selected} disabled={!allowed} title={allowed ? undefined : 'این مدل در فهرست مجاز بک‌اند نیست'} onClick={event => {
                            event.stopPropagation();
                            select();
                          }}><bdi>{model.id}</bdi>{selected && <span>انتخاب‌شده</span>}</button></td>
                          <td data-label="هزینهٔ ورودی">{model.inputPrice === null ? '—' : money.format(model.inputPrice)}</td>
                          <td data-label="هزینهٔ خروجی">{model.outputPrice === null ? '—' : money.format(model.outputPrice)}</td>
                          <td data-label="وضعیت قیمت">{!allowed ? 'غیرمجاز در بک‌اند' : model.isFree ? 'رایگان طبق API' : model.inputPrice === null && model.outputPrice === null ? 'اعلام نشده' : 'هزینه‌دار'}</td>
                        </tr>;
                      })}</tbody>
                    </table>
                  </div>
                  <nav className={formStyles.modelPagination} aria-label="صفحه‌بندی مدل‌ها">
                    <button type="button" disabled={currentModelPage === 1} onClick={() => setModelPage(currentModelPage - 1)}>قبلی</button>
                    <span role="status">صفحهٔ {currentModelPage.toLocaleString('fa-IR')} از {modelPageCount.toLocaleString('fa-IR')} · {matchingModels.length.toLocaleString('fa-IR')} مدل</span>
                    <button type="button" disabled={currentModelPage === modelPageCount} onClick={() => setModelPage(currentModelPage + 1)}>بعدی</button>
                  </nav>
                </> : visibleModels.length > 0 && <p role="status">مدلی با این جست‌وجو پیدا نشد.</p>}
              </>}
            </div>
            {settings.providerName === 'huggingface' && models.length > 0 && visibleModels.length === 0 &&
              <p>در فهرست زندهٔ فعلی، مسیر رایگان علامت‌گذاری نشده است. برای دیدن مدل‌های هزینه‌دار، «فقط مسیرهای رایگان» را خاموش کنید و پیش از فعال‌سازی قیمت هر مسیر را بررسی کنید.</p>}
            </>}
            {activeTab === 'prompt' && <>
            <details className={formStyles.promptEditor} open={promptExpanded} onToggle={event => setPromptExpanded(event.currentTarget.open)}>
              <summary><b>دستور تحلیل</b><small>{settings.prompt ? `${settings.prompt.length.toLocaleString('fa-IR')} نویسه` : 'هنوز دستوری ثبت نشده'}</small></summary>
              <button type="button" disabled={!savedSettings} onClick={() => { setSettings(current => ({ ...current, prompt: savedSettings?.prompt ?? '' })); setPromptExpanded(true); }}>بازگردانی متن ذخیره‌شده</button>
              <label className={formStyles.wide}>متن دستور تحلیل<textarea rows={9} maxLength={8000} value={settings.prompt}
                required={settings.enabled} onChange={event => setSettings({ ...settings, prompt: event.target.value })} /></label>
            </details>
            </>}
          </fieldset>
        </form>}
      {activeTab === 'usage' && <>
        <div className={formStyles.usageMeta}><b>{limitsSnapshot ? dayFormat.format(new Date(limitsSnapshot.day)) : 'آمار امروز'}</b><span>{limitsSnapshot?.usage ? `${limitsSnapshot.usage.completed.toLocaleString('fa-IR')} تحلیل موفق · ${limitsSnapshot.usage.failed.toLocaleString('fa-IR')} خطا` : loadingLimits ? 'در حال دریافت آمار…' : limitsError || 'هنوز درخواستی ثبت نشده'}</span><button type="button" disabled={loadingLimits} onClick={() => { void loadLimits(); void loadUsage(); }}>بازخوانی</button></div>
        {usageError && <p role="alert" className={styles.error}>{usageError}</p>}
        {usage.length ? <div className={styles.scroll}><table>
          <thead><tr>{['زمان تهران', 'مدل', 'توکن ورودی', 'توکن خروجی', 'مبلغ رزروشده', 'نتیجه'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{usage.map(row => <tr key={row.id}><td>{dateFormat.format(new Date(row.startedAt))}</td><td><bdi>{row.model}</bdi></td><td>{row.inputTokens == null ? '—' : row.inputTokens.toLocaleString('fa-IR')}</td><td>{row.outputTokens == null ? '—' : row.outputTokens.toLocaleString('fa-IR')}</td><td>{row.reservedMicros == null ? '—' : dollars(row.reservedMicros)}</td><td><span className={styles.status}>{outcomes[row.outcome] ?? row.outcome}</span></td></tr>)}</tbody>
        </table></div> : !usageError && <p>{loadingUsage ? 'در حال دریافت سوابق…' : 'سابقه‌ای پیدا نشد.'}</p>}
        {cursor !== null && <button type="button" disabled={loadingUsage} onClick={() => void loadUsage(cursor)}>سوابق بیشتر</button>}
      </>}
    </div>
    <section className={formStyles.saveBar} aria-label="ذخیره تنظیمات تحلیل">
      <label className={formStyles.toggle}><input type="checkbox" checked={settings.enabled} disabled={!settingsLoaded || saving} onChange={event => setSettings(current => ({ ...current, enabled: event.target.checked }))}/>تحلیل فعال باشد</label>
      <div><small>{dirty ? 'تغییرات ذخیره‌نشده دارید.' : 'همهٔ تغییرات ثبت شده‌اند.'}</small><button type="button" className={formStyles.primary} disabled={!settingsLoaded || saving || (settings.enabled && !settings.model)} onClick={() => void save()}>{saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</button></div>
    </section>
    {connectionOpen && <div className={formStyles.connectionBackdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setConnectionOpen(false); }}>
      <section ref={connectionDialogRef} tabIndex={-1} className={formStyles.connectionDialog} role="dialog" aria-modal="true" aria-labelledby="diagnostic-ai-connection-title">
        <header><h2 id="diagnostic-ai-connection-title">اتصال به سرویس تحلیل</h2><button type="button" onClick={() => setConnectionOpen(false)} aria-label="بستن">×</button></header>
        <form onSubmit={event => {
          event.preventDefault();
          const shouldReloadModels = Boolean(apiKey) && !modelsLoaded;
          setConnectionOpen(false); setConnectionNotice(''); setSettingsError('');
          setMessage(shouldReloadModels ? 'کلید ثبت شد؛ فهرست مدل‌ها دوباره دریافت می‌شود.' : 'اتصال در پیش‌نویس قرار گرفت؛ برای ذخیرهٔ نهایی، دکمهٔ پایین صفحه را بزنید.');
          if (shouldReloadModels) void loadModels(settings, apiKey, false);
        }}>
          <label>سرویس‌دهنده<select value={settings.providerName} onChange={event => selectProvider(event.target.value)}><option value="">انتخاب سایت سرویس‌دهنده</option>{providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select></label>
          <label>آدرس پایهٔ API<input dir="ltr" type="url" required value={settings.providerEndpoint} placeholder="https://example.com/v1" onChange={event => { setSettings(current => ({ ...current, providerEndpoint: event.target.value, model: '' })); setApiKey(''); setModels([]); setModelsLoaded(false); setModelSearch(''); setModelPage(1); setMessage(''); setSettingsError(''); setConnectionNotice(''); }}/><small>مسیرهای `/models` و `/chat/completions` به آدرس پایه اضافه می‌شوند. فقط HTTPS عمومی پذیرفته می‌شود.</small></label>
          {connectionNotice && <p role="status" className={formStyles.warning}>{connectionNotice}</p>}
          {(settings.apiKeyConfigured && sameSavedConnection || !!settings.model || !!connectionNotice) && <label>کلید API<input dir="ltr" type="password" autoComplete="new-password" required={!settings.apiKeyConfigured || !sameSavedConnection} value={apiKey} placeholder={settings.apiKeyConfigured && sameSavedConnection ? 'کلید ثبت شده؛ برای نگه‌داشتن خالی بگذارید' : 'کلید API این سرویس‌دهنده'} onChange={event => { setApiKey(event.target.value); setClearApiKey(false); }}/><small>کلید را از پنل همان سرویس‌دهنده بگیرید. شارژ حساب و اعتبار هم آنجا مدیریت می‌شود؛ رمز حساب کاربری را وارد نکنید.</small></label>}
          {settings.apiKeyConfigured && sameSavedConnection && <label className={formStyles.toggle}><input type="checkbox" checked={clearApiKey} onChange={event => { setClearApiKey(event.target.checked); if (event.target.checked) setApiKey(''); }}/>کلید ذخیره‌شده حذف شود و تحلیل غیرفعال بماند</label>}
          {clearApiKey && <p role="status" className={formStyles.warning}>با ذخیرهٔ تغییرها، کلید حذف و تحلیل غیرفعال می‌شود.</p>}
          <footer><button type="button" onClick={() => setConnectionOpen(false)}>انصراف</button><button type="submit" className={formStyles.primary}>اعمال در پیش‌نویس</button></footer>
        </form>
      </section>
    </div>}
    <details className={formStyles.limitsDisclosure}>
      <summary>سهمیه‌ها و کنترل هزینه</summary>
      <section className={formStyles.limitsPanel} aria-labelledby="diagnostic-ai-limits-heading">
      <div className={formStyles.summaryHeading}><div><h2 id="diagnostic-ai-limits-heading">سهمیه‌ها و کنترل هزینه</h2><p>مقادیر واقعی از سرور خوانده می‌شوند؛ سقف سایت و هزینهٔ رزرو به ازای درخواست تنظیم کنید.</p></div><button type="button" disabled={loadingLimits || savingLimits} onClick={() => void loadLimits()}>بازخوانی سهمیه‌ها</button></div>
      {limitsSnapshot && <div className={formStyles.readinessRow} aria-label="وضعیت پیکربندی محافظت"><span>پیکربندی کپچا: {limitsSnapshot.challengeReady ? 'ثبت شده' : 'ثبت نشده'}</span><span>پراکسی لبه: {limitsSnapshot.proxyConfigured ? 'تنظیم شده' : 'تنظیم نشده'}</span><small>این نشانگرها فقط وضعیت تنظیمات را گزارش می‌کنند، نه اتصال زنده یا اعتبار کلیدها.</small></div>}
      {limitsError && <p role="alert" className={formStyles.error}>{limitsError}</p>}
      {limitsMessage && <p role="status" className={formStyles.success}>{limitsMessage}</p>}
      {!limitsSnapshot ? <p role="status">{loadingLimits ? 'در حال دریافت سهمیه‌ها…' : 'سهمیه‌ها در دسترس نیستند؛ ابتدا دوباره دریافت کنید.'}</p> : <form onSubmit={saveLimits}>
        <fieldset disabled={loadingLimits || savingLimits} className={formStyles.limitsGrid}>
          {limitFields.map(field => {
            const dependentMin: Partial<Record<keyof Limits, number>> = {
              guestDaily: limitsForm.guestWindow,
              memberDaily: limitsForm.memberWindow,
              siteMinute: limitsForm.concurrent,
              challengeAfter: limitsForm.guestWindow,
              networkWindow: limitsForm.challengeAfter,
              requestMicros: limitsForm.budgetMicros > 0 ? 1 : 0,
            };
            return <label key={field.key}>{field.label}<input type="number" step="1" min={Math.max(field.min, dependentMin[field.key] ?? field.min)} max={field.max} value={limitsForm[field.key]} onChange={event => setLimitsForm(current => ({...current,[field.key]: Number(event.target.value)}))} /><small>{field.hint}</small></label>;
          })}
          <div className={formStyles.limitsActions}><p>تغییر نرخ، محاسبهٔ رزروهای گذشته را تغییر نمی‌دهد. رزرو جای سقف صورتحساب ارائه‌دهنده را نمی‌گیرد.</p><button className={formStyles.primary} type="submit">{savingLimits ? 'در حال ذخیره…' : 'ذخیره سهمیه‌ها'}</button></div>
        </fieldset>
      </form>}
      </section>
    </details>
  </section>;
}
