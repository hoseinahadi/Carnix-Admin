'use client';

import { useEffect, useState } from 'react';
import { Save, Trash2, Upload } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { useConfirm } from './ConfirmProvider';
import styles from './SupplierPricesWorkspace.module.css';

function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (char === ',' || char === '\n')) {
      row.push(field);
      field = '';
      if (char === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Invalid CSV');
  return rows;
}

const suppliers: Record<string, string> = { hamgam: 'همگام', mehrkhah: 'مهرخواه', barazesh: 'برازش' };
const statuses: Record<string, string> = {
  review: 'آماده بازبینی',
  missing_description: 'شرح ناقص',
  missing_supplier_code: 'کد نامشخص',
  currency_confirmation: 'واحد پول نامشخص',
};

export function SupplierPricesWorkspace() {
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [filename, setFilename] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [hasLocalUpload, setHasLocalUpload] = useState(false);
  const filtered = rows.filter(row =>
    (!onlyIssues || row.status !== 'review') &&
    [row.description, row.supplier_code, suppliers[row.supplier]].some(value => value?.includes(query.trim()))
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api('api/admin/supplier-prices?take=500')
      .then(response => {
        if (!active) return;
        const saved = unwrapList(response).map((row: Record<string, unknown>) => ({
          id: String(row.id ?? ''),
          supplier: String(row.supplier ?? ''),
          page: String(row.page ?? ''),
          supplier_code: String(row.supplier_code ?? ''),
          description: String(row.description ?? ''),
          amount: String(row.amount ?? ''),
          currency: String(row.currency ?? ''),
          status: String(row.status ?? 'review'),
          sourceFile: String(row.sourceFile ?? ''),
        }));
        setRows(saved);
        setFilename(saved[0]?.sourceFile ?? '');
      })
      .catch(cause => {
        if (active) setLoadError(cause instanceof Error ? cause.message : 'دریافت پیش‌نویس قیمت‌ها ناموفق بود.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function loadFile(file?: File) {
    if (!file) return;
    try {
      const [headers, ...data] = parseCsv(await file.text());
      const required = ['supplier', 'page', 'supplier_code', 'description', 'amount', 'currency', 'status'];
      if (!required.every(key => headers?.includes(key)) || data.some(row => row.length !== headers.length)) {
        throw new Error('Invalid format');
      }
      setRows(data.map(row => Object.fromEntries(headers.map((key, index) => [key, row[index]]))));
      setFilename(file.name);
      setHasLocalUpload(true);
      setError('');
      setSaveMessage('');
    } catch {
      setError('فایل خوانده نشد. خروجی CSV ابزار استخراج قیمت را انتخاب کنید.');
    }
  }

  async function saveDrafts() {
    if (!rows.length || !filename) return;
    setSaving(true);
    setError('');
    try {
      const result = await api<{ insertedRows?: number; duplicateRows?: number }>('api/admin/supplier-prices/import', {
        method: 'POST',
        body: {
          sourceFile: filename,
          rows: rows.map(row => ({
            supplier: row.supplier,
            page: row.page,
            supplierCode: row.supplier_code,
            description: row.description,
            amount: row.amount,
            currency: row.currency,
            status: row.status,
          })),
        },
      });
      setSaveMessage(`${Number(result.insertedRows ?? 0).toLocaleString('fa-IR')} ردیف ذخیره شد؛ ${Number(result.duplicateRows ?? 0).toLocaleString('fa-IR')} ردیف تکراری بود.`);
      setHasLocalUpload(false);
      setReload(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ذخیره پیش‌نویس قیمت‌ها ناموفق بود.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteDraft(row: Record<string, string>) {
    if (!row.id || !(await confirm({
      title: 'حذف پیش‌نویس قیمت',
      message: `پیش‌نویس قیمت «${row.description || row.supplier_code || row.supplier}» حذف شود؟`,
      confirmLabel: 'حذف پیش‌نویس',
      danger: true,
    }))) return;
    setDeletingId(row.id);
    setError('');
    try {
      await api(`api/admin/supplier-prices/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
      setRows(current => current.filter(item => item.id !== row.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حذف پیش‌نویس قیمت انجام نشد.');
    } finally {
      setDeletingId('');
    }
  }

  return <section className={styles.workspace} dir="rtl">
    <header className={styles.hero}>
      <div>
        <h1>قیمت تأمین‌کننده‌ها</h1>
        <p>فهرست قیمت PDF را با ابزار استخراج به CSV تبدیل کنید و ردیف‌ها را اینجا بازبینی و ذخیره کنید. این کار قیمت فروش محصول را تغییر نمی‌دهد.</p>
      </div>
      <label className={styles.upload}>
        <Upload size={19} aria-hidden="true" />
        <span>انتخاب فایل CSV</span>
        <input type="file" accept=".csv,text/csv" onChange={event => {
          void loadFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }} />
      </label>
    </header>
    <details className={styles.guide}>
      <summary>راهنمای تبدیل PDF به فایل قابل بازبینی</summary>
      <ol>
        <li>در PowerShell و پوشهٔ اصلی پروژهٔ Admin، یک بار وابستگی استخراج متن PDF را نصب کنید: <code dir="ltr">py -3 -m pip install pymupdf</code></li>
        <li>PDF را با الگوی تأمین‌کننده به CSV تبدیل کنید. نمونه برای همگام: <code dir="ltr">py -3 scripts/supplier-prices/extract.py hamgam &quot;hamgam.pdf&quot; &quot;review.csv&quot;</code></li>
        <li>برای مهرخواه یا برازش، نام تأمین‌کننده را به <code dir="ltr">mehrkhah</code> یا <code dir="ltr">barazesh</code> تغییر دهید. اگر واحد قیمت در PDF مشخص است، آن را با <code dir="ltr">--currency IRR</code> یا <code dir="ltr">--currency IRT</code> اعلام کنید.</li>
        <li>فایل <code dir="ltr">review.csv</code> را انتخاب کنید، ردیف‌های نیازمند بررسی را فیلتر و بازبینی کنید، سپس «ذخیره پیش‌نویس‌ها» را بزنید.</li>
      </ol>
      <p>ردیف‌های مبهم فقط برای بازبینی ذخیره می‌شوند؛ این ابزار قیمت زندهٔ محصول را تغییر نمی‌دهد.</p>
    </details>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {saveMessage && <p role="status" className={styles.saved}>{saveMessage}</p>}
    <div className={styles.panel}>
      {loading && !hasLocalUpload ? <p role="status">در حال دریافت پیش‌نویس‌های ذخیره‌شده…</p> : loadError && !hasLocalUpload ? <div role="alert" className={styles.loadError}><span>دریافت پیش‌نویس‌های قبلی ناموفق بود: {loadError}</span><button type="button" className={styles.save} onClick={() => setReload(value => value + 1)}>تلاش دوباره</button><small>همچنان می‌توانید فایل CSV تازه‌ای برای بازبینی بارگذاری کنید.</small></div> : rows.length === 0 ? <p>خروجی CSV همگام، مهرخواه یا برازش را برای بازبینی بارگذاری کنید.</p> : <>
        <div className={styles.toolbar}>
          <div><strong>{filtered.length.toLocaleString('fa-IR')} ردیف</strong><small>{filename}</small></div>
          <input type="search" aria-label="جست‌وجوی کالا" placeholder="نام کالا، کد یا تأمین‌کننده" value={query} onChange={event => setQuery(event.target.value)} />
          <label><input type="checkbox" checked={onlyIssues} onChange={event => setOnlyIssues(event.target.checked)} /> فقط موارد نیازمند بررسی</label>
          <button type="button" className={styles.save} disabled={saving || !hasLocalUpload || !filename || rows.length === 0} onClick={() => void saveDrafts()}><Save size={16} />{saving ? 'در حال ذخیره…' : 'ذخیره پیش‌نویس‌ها'}</button>
        </div>
        <div className={styles.scroll}><table>
          <thead><tr>{['تأمین‌کننده', 'کد قطعه', 'شرح کالا', 'مبلغ', 'واحد', 'صفحه', 'وضعیت', ...(!hasLocalUpload ? ['عملیات'] : [])].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{filtered.map((row, index) => <tr key={index}>
            <td data-label="تأمین‌کننده">{suppliers[row.supplier] ?? row.supplier}</td>
            <td data-label="کد قطعه" dir="ltr">{row.supplier_code || '—'}</td>
            <td data-label="شرح کالا">{row.description || '—'}</td>
            <td data-label="مبلغ">{row.amount?.trim() ? Number(row.amount).toLocaleString('fa-IR') : '—'}</td>
            <td data-label="واحد">{row.currency === 'IRR' ? 'ریال' : row.currency === 'IRT' ? 'تومان' : '—'}</td>
            <td data-label="صفحه">{row.page}</td>
            <td data-label="وضعیت"><span className={styles.status}>{statuses[row.status] ?? row.status}</span></td>
            {!hasLocalUpload && <td data-label="عملیات"><button type="button" className={styles.delete} disabled={!row.id || deletingId !== ''} onClick={() => void deleteDraft(row)}><Trash2 size={15} aria-hidden="true" />{deletingId === row.id ? 'در حال حذف…' : 'حذف'}</button></td>}
          </tr>)}</tbody>
        </table></div>
        {filtered.length === 0 && <p>ردیفی با این فیلتر پیدا نشد.</p>}
      </>}
    </div>
  </section>;
}
