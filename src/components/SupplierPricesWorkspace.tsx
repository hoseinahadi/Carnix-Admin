'use client';

import { useState } from 'react';
import { Upload } from 'lucide-react';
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
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [filename, setFilename] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const filtered = rows.filter(row =>
    (!onlyIssues || row.status !== 'review') &&
    [row.description, row.supplier_code, suppliers[row.supplier]].some(value => value?.includes(query.trim()))
  );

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
      setError('');
    } catch {
      setError('فایل خوانده نشد. خروجی CSV ابزار استخراج قیمت را انتخاب کنید.');
    }
  }

  return <section className={styles.workspace} dir="rtl">
    <header className={styles.hero}>
      <div>
        <h1>قیمت تأمین‌کننده‌ها</h1>
        <p>قیمت‌های استخراج‌شده از لیست تأمین‌کننده‌ها را قبل از ثبت بررسی کنید.</p>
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
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.panel}>
      {rows.length === 0 ? <p>خروجی CSV همگام، مهرخواه یا برازش را برای بازبینی بارگذاری کنید.</p> : <>
        <div className={styles.toolbar}>
          <div><strong>{filtered.length.toLocaleString('fa-IR')} ردیف</strong><small>{filename}</small></div>
          <input type="search" aria-label="جست‌وجوی کالا" placeholder="نام کالا، کد یا تأمین‌کننده" value={query} onChange={event => setQuery(event.target.value)} />
          <label><input type="checkbox" checked={onlyIssues} onChange={event => setOnlyIssues(event.target.checked)} /> فقط موارد نیازمند بررسی</label>
        </div>
        <div className={styles.scroll}><table>
          <thead><tr>{['تأمین‌کننده', 'کد قطعه', 'شرح کالا', 'مبلغ', 'واحد', 'صفحه', 'وضعیت'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{filtered.map((row, index) => <tr key={index}>
            <td>{suppliers[row.supplier] ?? row.supplier}</td>
            <td dir="ltr">{row.supplier_code || '—'}</td>
            <td>{row.description || '—'}</td>
            <td>{Number(row.amount).toLocaleString('fa-IR')}</td>
            <td>{row.currency === 'IRR' ? 'ریال' : row.currency === 'IRT' ? 'تومان' : '—'}</td>
            <td>{row.page}</td>
            <td><span className={styles.status}>{statuses[row.status] ?? row.status}</span></td>
          </tr>)}</tbody>
        </table></div>
        {filtered.length === 0 && <p>ردیفی با این فیلتر پیدا نشد.</p>}
      </>}
    </div>
  </section>;
}
