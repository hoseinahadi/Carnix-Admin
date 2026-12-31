"use client";

import endpoints from '@/lib/endpoints.json';
import { useMemo, useState } from 'react';
import { api, fillPath } from '@/lib/api';
import { useToast } from './Toast';

type Endpoint = { method: string; path: string; action: string; auth?: string; controller: string };
type HistoryItem = { endpoint: Endpoint; ranAt: string; ok: boolean; output: unknown };

export function ApiCenter() {
  const { show } = useToast();
  const [queryText, setQueryText] = useState('');
  const [selected, setSelected] = useState<Endpoint | null>(null);
  const [params, setParams] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('{}');
  const [body, setBody] = useState('{}');
  const [result, setResult] = useState<unknown>(null);
  const [activePanel, setActivePanel] = useState<'request' | 'response' | 'history'>('request');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const all = useMemo<Endpoint[]>(() => endpoints.flatMap((controller: any) =>
    controller.endpoints.map((endpoint: any) => ({ ...endpoint, controller: controller.controller }))), []);
  const filtered = all.filter(endpoint => !queryText ||
    `${endpoint.method} ${endpoint.path} ${endpoint.action} ${endpoint.controller}`.toLocaleLowerCase().includes(queryText.toLocaleLowerCase()));

  const pick = (endpoint: Endpoint) => {
    setSelected(endpoint);
    setResult(null);
    setActivePanel('request');
    const values: Record<string, string> = {};
    for (const match of endpoint.path.matchAll(/\{([^}:]+)(?::[^}]+)?\}/g)) values[match[1]] = '';
    setParams(values);
    setQuery('{}');
    setBody('{}');
  };

  const run = async () => {
    if (!selected || busy) return;
    if (selected.method !== 'GET') {
      show('مرکز API در محیط فقط‌خواندنی است؛ فقط درخواست‌های GET اجرا می‌شوند.', 'error');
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
      setHistory(current => [{ endpoint: selected, ranAt: new Date().toLocaleString('fa-IR'), ok: true, output: response }, ...current].slice(0, 30));
      setActivePanel('response');
      show('درخواست با موفقیت اجرا شد.');
    } catch (cause: any) {
      const output = cause?.data ?? { error: cause?.message || 'اجرای درخواست ناموفق بود.' };
      setResult(output);
      setHistory(current => [{ endpoint: selected, ranAt: new Date().toLocaleString('fa-IR'), ok: false, output }, ...current].slice(0, 30));
      setActivePanel('response');
      show(cause?.message || 'اجرای درخواست ناموفق بود.', 'error');
    } finally { setBusy(false); }
  };

  return <>
    <div className="page-head"><div><div className="eyebrow">سیستم</div><h1>مرکز API</h1><p>پوشش Routeهای استخراج‌شده از Controllerهای بک‌اند برای عملیات تخصصی و Endpointهایی که صفحهٔ مستقل ندارند.</p></div><div className="endpoint-count">{all.length.toLocaleString('fa-IR')} اکشن</div></div>
    <div className="api-center">
      <div className="card endpoint-list">
        <div className="searchbox"><span aria-hidden="true">⌕</span><input value={queryText} onChange={event => setQueryText(event.target.value)} placeholder="Controller، Route یا Action..." aria-label="جست‌وجوی Endpoint" /></div>
        <div className="endpoint-scroll" aria-label="فهرست Endpointها">{filtered.map((endpoint, index) => <button type="button" className={selected === endpoint ? 'selected' : ''} onClick={() => pick(endpoint)} key={`${endpoint.method}-${endpoint.path}-${index}`} aria-pressed={selected === endpoint}>
          <b className={`method ${endpoint.method.toLowerCase()}`}>{endpoint.method}</b><span><strong>{endpoint.path || '(root)'}</strong><small>{endpoint.controller} · {endpoint.action}</small></span><i aria-label={endpoint.auth === 'admin' ? 'نیازمند نقش مدیر' : endpoint.auth === 'auth' ? 'نیازمند ورود' : 'عمومی'}>{endpoint.auth === 'admin' ? '🔐 مدیر' : endpoint.auth === 'auth' ? '🔐' : '○'}</i>
        </button>)}</div>
        {!filtered.length && <div className="empty small">Endpointی با این جست‌وجو پیدا نشد.</div>}
      </div>
      <div className="card api-runner"><div className="api-runner-environment"><span>محیط آزمایشی</span><b>فقط‌خواندنی</b><small>درخواست‌های تغییردهنده اجرا نمی‌شوند.</small></div><nav className="api-center-tabs" aria-label="پنل مرکز API" role="tablist">{([['request','درخواست'],['response','پاسخ'],['history','تاریخچه']] as const).map(([id,label])=><button key={id} type="button" role="tab" aria-selected={activePanel===id} className={activePanel===id?'active':''} onClick={()=>setActivePanel(id)}>{label}{id==='history'&&history.length>0&&<small>{history.length.toLocaleString('fa-IR')}</small>}</button>)}</nav>{activePanel==='history' ? <div className="api-history">{history.length ? history.map((item,index)=><button type="button" key={`${item.endpoint.method}-${item.endpoint.path}-${item.ranAt}-${index}`} onClick={()=>{setSelected(item.endpoint);setResult(item.output);setActivePanel('response');}}><b className={`method ${item.endpoint.method.toLowerCase()}`}>{item.endpoint.method}</b><span><strong dir="ltr">/{item.endpoint.path}</strong><small>{item.endpoint.controller} · {item.endpoint.action} · {item.ranAt}</small></span><em className={item.ok?'ok':'failed'}>{item.ok?'موفق':'ناموفق'}</em></button>) : <div className="empty"><b>در این نشست درخواستی اجرا نشده است</b><span>پس از اجرای یک درخواست، نتیجه در تاریخچه می‌ماند.</span></div>}</div> : !selected ? <div className="empty"><b>یک Endpoint انتخاب کنید</b><span>Routeهای قابل‌شناسایی از بک‌اند در فهرست کناری هستند.</span></div> : <>
        <header><b className={`method ${selected.method.toLowerCase()}`}>{selected.method}</b><div><strong>/{selected.path}</strong><small>{selected.controller} → {selected.action}</small></div></header>
        {activePanel==='response' ? <div className="response api-response-panel" aria-live="polite">{result === null ? <div className="empty"><b>پاسخی برای نمایش نیست</b><span>برای اجرای GET به تب درخواست بروید.</span></div> : <><h4>پاسخ درخواست</h4><pre>{typeof result === 'string' ? result : JSON.stringify(result, null, 2)}</pre></>}</div> : <>
        {Object.keys(params).length > 0 && <div className="param-grid"><h4>پارامترهای مسیر</h4>{Object.keys(params).map(key => <label key={key}><span>{key} *</span><input required value={params[key]} onChange={event => setParams(current => ({ ...current, [key]: event.target.value }))} /></label>)}</div>}
        <label className="code-field"><span>Query JSON</span><textarea value={query} onChange={event => setQuery(event.target.value)} rows={4} spellCheck={false} aria-label="Query JSON" /></label>
        {selected.method !== 'GET' && selected.method !== 'DELETE' && <label className="code-field"><span>Body JSON</span><textarea value={body} onChange={event => setBody(event.target.value)} rows={9} spellCheck={false} aria-label="Body JSON" /></label>}
        <button type="button" className="primary run" disabled={busy || selected.method !== 'GET'} onClick={() => void run()}>{busy ? 'در حال اجرا...' : selected.method !== 'GET' ? 'فقط‌خواندنی · درخواست اجرا نمی‌شود' : 'اجرای درخواست'}</button>
        </>}
      </>}</div>
    </div>
  </>;
}
