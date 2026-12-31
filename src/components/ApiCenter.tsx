"use client";

import endpoints from '@/lib/endpoints.json';
import { useMemo, useState } from 'react';
import { api, fillPath } from '@/lib/api';
import { formatTehranDateTime } from '@/lib/tehran-date';
import { useToast } from './Toast';

type Endpoint = { method: string; path: string; action: string; auth?: string; controller: string };
type HistoryItem = { endpoint: Endpoint; ranAt: string; ok: boolean; output: unknown };
type Panel = 'request' | 'response' | 'history';

const displayController = (name: string) => name.replace(/Controller$/i, '') || name;
const parameterLabel = (name: string, endpoint: Endpoint) => {
  if (name.toLowerCase() === 'id' && /product/i.test(endpoint.controller)) return 'شناسه محصول';
  if (name.toLowerCase() === 'id') return 'شناسه';
  return name;
};
const initialParams = (endpoint: Endpoint | null) => {
  const values: Record<string, string> = {};
  for (const match of endpoint?.path.matchAll(/\{([^}:]+)(?::[^}]+)?\}/g) ?? []) {
    values[match[1]] = match[1].toLowerCase() === 'id' ? '1003' : '';
  }
  return values;
};

export function ApiCenter() {
  const { show } = useToast();
  const all = useMemo<Endpoint[]>(() => endpoints.flatMap((controller: any) =>
    controller.endpoints.map((endpoint: any) => ({ ...endpoint, controller: controller.controller }))), []);
  const controllers = useMemo(() => [...new Set(all.map(endpoint => endpoint.controller))], [all]);
  const initialEndpoint = useMemo(() =>
    all.find(endpoint => /product/i.test(endpoint.controller) && endpoint.action === 'GetById' && endpoint.method === 'GET') ?? all[0] ?? null,
  [all]);
  const [selected, setSelected] = useState<Endpoint | null>(initialEndpoint);
  const [params, setParams] = useState<Record<string, string>>(() => initialParams(initialEndpoint));
  const [query, setQuery] = useState('{}');
  const [body, setBody] = useState('{}');
  const [queryOpen, setQueryOpen] = useState(false);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [result, setResult] = useState<unknown>(null);
  const [activePanel, setActivePanel] = useState<Panel>('request');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [busy, setBusy] = useState(false);

  const pick = (endpoint: Endpoint) => {
    setSelected(endpoint);
    setResult(null);
    setActivePanel('request');
    setParams(initialParams(endpoint));
    setQuery('{}');
    setBody('{}');
    setQueryOpen(false);
    setBodyOpen(false);
  };
  const controllerOptions = all.filter(endpoint => endpoint.controller === selected?.controller);
  const selectedIndex = selected ? all.indexOf(selected) : -1;
  const responseExample = selected && /product/i.test(selected.controller) && selected.action === 'GetById'
    ? { code: '0012', stock: 12, reserved: 3 }
    : null;

  const run = async () => {
    if (!selected || busy) return;
    if (selected.method !== 'GET') {
      show('محیط آزمایشی فقط‌خواندنی است؛ درخواست‌های تغییردهنده اجرا نمی‌شوند.', 'error');
      return;
    }
    const missing = Object.keys(params).filter(key => !params[key].trim());
    if (missing.length) {
      show(`مقدار مسیر «${missing.join('، ')}» را وارد کنید.`, 'error');
      return;
    }
    setBusy(true);
    try {
      let parsedQuery: Record<string, unknown> = {};
      let parsedBody: unknown;
      try {
        if (query.trim()) parsedQuery = JSON.parse(query);
        if (selected.method !== 'GET' && selected.method !== 'DELETE' && body.trim()) parsedBody = JSON.parse(body);
        if (!parsedQuery || Array.isArray(parsedQuery) || typeof parsedQuery !== 'object') throw new Error('Query JSON باید یک شیء باشد.');
      } catch (cause) {
        throw new Error(cause instanceof Error && cause.message !== 'Unexpected end of JSON input'
          ? `JSON نامعتبر است: ${cause.message}` : 'ساختار Query یا Body باید JSON معتبر باشد.');
      }
      const response = await api(fillPath(selected.path, params), {
        method: selected.method, query: parsedQuery, body: parsedBody,
      });
      setResult(response);
      setHistory(current => [{ endpoint: selected, ranAt: formatTehranDateTime(new Date()), ok: true, output: response }, ...current].slice(0, 30));
      setActivePanel('response');
      show('درخواست با موفقیت اجرا شد.');
    } catch (cause: any) {
      const output = cause?.data ?? { error: cause?.message || 'اجرای درخواست ناموفق بود.' };
      setResult(output);
      setHistory(current => [{ endpoint: selected, ranAt: formatTehranDateTime(new Date()), ok: false, output }, ...current].slice(0, 30));
      setActivePanel('response');
      show(cause?.message || 'اجرای درخواست ناموفق بود.', 'error');
    } finally { setBusy(false); }
  };

  return <>
    <section className="api-center-card" aria-label="محیط آزمایشی API">
      <nav className="api-center-tabs" aria-label="پنل مرکز API" role="tablist">
        {([['request', 'درخواست'], ['response', 'پاسخ'], ['history', 'تاریخچه']] as const).map(([id, label]) =>
          <button key={id} type="button" role="tab" aria-selected={activePanel === id} className={activePanel === id ? 'active' : ''} onClick={() => setActivePanel(id)}>
            {label}{id === 'history' && history.length > 0 && <small>{history.length.toLocaleString('fa-IR')}</small>}
          </button>)}
      </nav>

      {activePanel === 'history' ? <div className="api-center-history">
        {history.length ? history.map((item, index) => <button type="button" key={`${item.endpoint.method}-${item.endpoint.path}-${item.ranAt}-${index}`} onClick={() => { pick(item.endpoint); setResult(item.output); setActivePanel('response'); }}>
          <b className={`method ${item.ok ? 'get' : 'failed'}`}>{item.ok ? '۲۰۰' : 'خطا'}</b><span><strong dir="ltr">/{item.endpoint.path}</strong><small>{displayController(item.endpoint.controller)} · {item.endpoint.action} · {item.ranAt}</small></span><em className={item.ok ? 'ok' : 'failed'}>{item.ok ? 'موفق' : 'ناموفق'}</em>
        </button>) : <div className="api-center-empty"><b>در این نشست درخواستی اجرا نشده است</b><span>پس از اجرای یک درخواست، نتیجه در تاریخچه می‌ماند.</span></div>}
      </div> : <>
        <header className="api-center-heading"><b>محیط آزمایشی</b><span>فقط خواندن</span></header>
        {activePanel === 'request' ? <div className="api-center-request">
          <div className="api-center-select-grid">
            <label><span>کنترلر</span><select aria-label="کنترلر" value={selected?.controller ?? ''} onChange={event => { const next = all.find(endpoint => endpoint.controller === event.target.value); if (next) pick(next); }}>
              {controllers.map(controller => <option key={controller} value={controller}>{displayController(controller)}</option>)}
            </select></label>
            <label><span>عملیات</span><select aria-label="عملیات" value={selectedIndex} onChange={event => { const next = all[Number(event.target.value)]; if (next) pick(next); }}>
              {controllerOptions.map(endpoint => <option key={`${endpoint.method}-${endpoint.path}-${endpoint.action}`} value={all.indexOf(endpoint)}>{endpoint.action} · {endpoint.method}</option>)}
            </select></label>
          </div>
          <div className="api-center-field"><label>مسیر نمونه</label><code dir="ltr">{selected ? `${selected.method} /${selected.path}` : 'Endpoint انتخاب نشده'}</code></div>
          {Object.keys(params).map(key => <label className="api-center-field" key={key}><span>{parameterLabel(key, selected! )}</span><input dir="ltr" value={params[key]} onChange={event => setParams(current => ({ ...current, [key]: event.target.value }))}/></label>)}
          <div className="api-center-field"><label>نوع پاسخ</label><code dir="ltr">application/json</code></div>
          <details className="api-center-advanced" open={queryOpen} onToggle={event => setQueryOpen(event.currentTarget.open)}>
            <summary>پارامترهای Query اختیاری</summary><textarea value={query} onChange={event => setQuery(event.target.value)} rows={4} spellCheck={false} aria-label="Query JSON" dir="ltr" />
          </details>
          {selected && selected.method !== 'GET' && <details className="api-center-advanced" open={bodyOpen} onToggle={event => setBodyOpen(event.currentTarget.open)}>
            <summary>بدنهٔ درخواست JSON</summary><textarea value={body} onChange={event => setBody(event.target.value)} rows={6} spellCheck={false} aria-label="Body JSON" dir="ltr" />
          </details>}
          <div className="api-center-run-row"><button type="button" className="primary" disabled={busy || selected?.method !== 'GET'} onClick={() => void run()}>{busy ? 'در حال اجرا…' : selected?.method !== 'GET' ? 'فقط خواندن · این درخواست اجرا نمی‌شود' : 'اجرای آزمایشی'}</button>
            {selected?.method !== 'GET' && <small>این ابزار برای جلوگیری از تغییر ناخواسته، فقط درخواست GET را می‌فرستد.</small>}
          </div>
          <section className="api-center-sample" aria-live="polite"><header><b>{result === null ? 'پاسخ نمونه' : 'پاسخ درخواست'}</b>{result === null && responseExample && <span>نمونهٔ نمایشی</span>}</header>
            {result !== null ? <><small className="api-center-success">پاسخ دریافت شد</small><pre>{typeof result === 'string' ? result : JSON.stringify(result, null, 2)}</pre></>
              : responseExample ? <><small className="api-center-success">۲۰۰ · موفق</small><label>JSON</label><pre>{JSON.stringify(responseExample)}</pre></>
                : <div className="api-center-empty"><span>پس از اجرای درخواست، پاسخ واقعی در این بخش نمایش داده می‌شود.</span></div>}
          </section>
        </div> : <div className="api-center-response" aria-live="polite">
          {result === null ? <div className="api-center-empty"><b>پاسخی برای نمایش نیست</b><span>برای اجرای درخواست، تب درخواست را باز کنید.</span></div> : <><span className="api-center-success">پاسخ آخرین درخواست</span><pre>{typeof result === 'string' ? result : JSON.stringify(result, null, 2)}</pre></>}
        </div>}
      </>}
    </section>
  </>;
}
