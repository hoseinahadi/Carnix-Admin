"use client";

import endpoints from '@/lib/endpoints.json';
import { useMemo, useState } from 'react';
import { api, fillPath } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';

type Endpoint = { method: string; path: string; action: string; auth?: string; controller: string };

export function ApiCenter() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [queryText, setQueryText] = useState('');
  const [selected, setSelected] = useState<Endpoint | null>(null);
  const [params, setParams] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('{}');
  const [body, setBody] = useState('{}');
  const [result, setResult] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const all = useMemo<Endpoint[]>(() => endpoints.flatMap((controller: any) =>
    controller.endpoints.map((endpoint: any) => ({ ...endpoint, controller: controller.controller }))), []);
  const filtered = all.filter(endpoint => !queryText ||
    `${endpoint.method} ${endpoint.path} ${endpoint.action} ${endpoint.controller}`.toLocaleLowerCase().includes(queryText.toLocaleLowerCase()));

  const pick = (endpoint: Endpoint) => {
    setSelected(endpoint);
    setResult(null);
    const values: Record<string, string> = {};
    for (const match of endpoint.path.matchAll(/\{([^}:]+)(?::[^}]+)?\}/g)) values[match[1]] = '';
    setParams(values);
    setQuery('{}');
    setBody('{}');
  };

  const run = async () => {
    if (!selected || busy) return;
    const missing = Object.keys(params).filter(key => !params[key].trim());
    if (missing.length) {
      show(`مقدار مسیر «${missing.join('، ')}» را وارد کنید.`, 'error');
      return;
    }
    if (selected.method !== 'GET' && !(await confirm({ title: 'اجرای درخواست تغییر‌دهنده', message: `درخواست ${selected.method} ممکن است اطلاعات را تغییر دهد. برای «${selected.path}» اجرا شود؟`, confirmLabel: 'اجرای درخواست', danger: true }))) return;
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
      show('درخواست با موفقیت اجرا شد.');
    } catch (cause: any) {
      setResult(cause?.data ?? { error: cause?.message || 'اجرای درخواست ناموفق بود.' });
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
      <div className="card api-runner">{!selected ? <div className="empty"><b>یک Endpoint انتخاب کنید</b><span>Routeهای قابل‌شناسایی از بک‌اند در فهرست کناری هستند.</span></div> : <>
        <header><b className={`method ${selected.method.toLowerCase()}`}>{selected.method}</b><div><strong>/{selected.path}</strong><small>{selected.controller} → {selected.action}</small></div></header>
        {Object.keys(params).length > 0 && <div className="param-grid"><h4>پارامترهای مسیر</h4>{Object.keys(params).map(key => <label key={key}><span>{key} *</span><input required value={params[key]} onChange={event => setParams(current => ({ ...current, [key]: event.target.value }))} /></label>)}</div>}
        <label className="code-field"><span>Query JSON</span><textarea value={query} onChange={event => setQuery(event.target.value)} rows={4} spellCheck={false} aria-label="Query JSON" /></label>
        {selected.method !== 'GET' && selected.method !== 'DELETE' && <label className="code-field"><span>Body JSON</span><textarea value={body} onChange={event => setBody(event.target.value)} rows={9} spellCheck={false} aria-label="Body JSON" /></label>}
        <button type="button" className="primary run" disabled={busy} onClick={() => void run()}>{busy ? 'در حال اجرا...' : selected.method === 'DELETE' ? 'اجرای حذف…' : 'اجرای درخواست'}</button>
        {result !== null && <div className="response" aria-live="polite"><h4>پاسخ</h4><pre>{typeof result === 'string' ? result : JSON.stringify(result, null, 2)}</pre></div>}
      </>}</div>
    </div>
  </>;
}
