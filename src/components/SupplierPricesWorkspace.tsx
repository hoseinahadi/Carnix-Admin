'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Check, FileText, Link2, Search, Save, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { formatTehranDateTime } from '@/lib/tehran-date';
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
type SupplierRow = Record<string, string>;
type ProductMatch = { productId: number; productName: string; productCode: string };
const supplierTabs = [['import', 'ورود قیمت'], ['drafts', 'پیش‌نویس‌ها'], ['history', 'سوابق ورود']] as const;

export function SupplierPricesWorkspace() {
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [filename, setFilename] = useState('');
  const [supplier, setSupplier] = useState('hamgam');
  const [view, setView] = useState<typeof supplierTabs[number][0]>('import');
  const [reviewTab, setReviewTab] = useState<'review' | 'matched'>('review');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [amountAscending, setAmountAscending] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [hasLocalUpload, setHasLocalUpload] = useState(false);
  const [matchRow, setMatchRow] = useState<SupplierRow | null>(null);
  const [matchingId, setMatchingId] = useState('');
  const searchTerm = query.trim().toLocaleLowerCase();
  const filtered = useMemo(() => {
    const result = rows.filter(row =>
      (reviewTab === 'matched' ? Boolean(row.matchedProductId) : !row.matchedProductId) &&
      (!onlyIssues || row.status !== 'review') &&
      [row.description, row.supplier_code, suppliers[row.supplier], row.matchedProductName, row.matchedProductCode]
        .some(value => value?.toLocaleLowerCase().includes(searchTerm))
    );
    if (amountAscending !== null) result.sort((left, right) => {
      const a = Number(left.amount);
      const b = Number(right.amount);
      const validA = Number.isFinite(a);
      const validB = Number.isFinite(b);
      if (!validA || !validB) return validA === validB ? 0 : validA ? -1 : 1;
      return amountAscending ? a - b : b - a;
    });
    return result;
  }, [rows, reviewTab, onlyIssues, searchTerm, amountAscending]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api('api/admin/supplier-prices?take=500')
      .then(response => {
        if (!active) return;
        const saved = unwrapList(response).map((row: Record<string, unknown>) => ({
          id: String(row.supplierPriceQuoteId ?? row.id ?? ''),
          supplier: String(row.supplier ?? ''),
          page: String(row.page ?? ''),
          supplier_code: String(row.supplier_code ?? ''),
          description: String(row.description ?? ''),
          amount: String(row.amount ?? ''),
          currency: String(row.currency ?? ''),
          status: String(row.status ?? 'review'),
          sourceFile: String(row.sourceFile ?? ''),
          matchedProductId: row.matchedProductId == null ? '' : String(row.matchedProductId),
          matchedProductName: String(row.matchedProductName ?? ''),
          matchedProductCode: String(row.matchedProductCode ?? ''),
          importedAt: String(row.importedAt ?? ''),
        }));
        setRows(saved);
        setFilename(saved[0]?.sourceFile ?? '');
        if (saved[0]?.supplier) setSupplier(saved[0].supplier);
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
      const parsed = data.map(row => Object.fromEntries(headers.map((key, index) => [key, row[index]])));
      if (parsed.some(row => row.supplier !== supplier)) throw new Error('Supplier mismatch');
      setRows(parsed);
      setFilename(file.name);
      setHasLocalUpload(true);
      setError('');
      setSaveMessage('');
    } catch {
      setError('فایل خوانده نشد یا تأمین‌کنندهٔ داخل CSV با انتخاب فرم یکی نیست. خروجی CSV ابزار استخراج قیمت را برای همین تأمین‌کننده انتخاب کنید.');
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

  async function deleteDraft(row: SupplierRow) {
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

  async function matchProduct(row: SupplierRow, productId: number | null) {
    if (!row.id) return;
    setMatchingId(row.id);
    setError('');
    try {
      await api(`api/admin/supplier-prices/${encodeURIComponent(row.id)}/match`, { method: 'PUT', body: { productId } });
      setMatchRow(null);
      setReload(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تطبیق محصول ذخیره نشد.');
    } finally { setMatchingId(''); }
  }

  const importGroups = useMemo(() => {
    const groups = new Map<string, SupplierRow[]>();
    rows.forEach(row => groups.set(row.sourceFile, [...(groups.get(row.sourceFile) ?? []), row]));
    return [...groups.entries()].map(([sourceFile, items]) => ({ sourceFile, items, latest: items[0]?.importedAt ?? '', supplier: items[0]?.supplier ?? '' }))
      .sort((a, b) => Date.parse(b.latest) - Date.parse(a.latest));
  }, [rows]);
  const stats = useMemo(() => ({
    total: rows.length,
    matched: rows.filter(row => Boolean(row.matchedProductId)).length,
    needsReview: rows.filter(row => !row.matchedProductId).length,
    issues: rows.filter(row => row.status !== 'review').length,
  }), [rows]);

  return <section className={styles.workspace} dir="rtl">
    <section className={styles.panel}>
      <nav className={styles.tabs} role="tablist" aria-label="مدیریت ورود قیمت تأمین‌کننده">
        {supplierTabs.map(([key, label]) => <button type="button" role="tab" aria-selected={view === key} className={view === key ? styles.activeTab : ''} key={key} onClick={() => setView(key)}>{label}</button>)}
      </nav>
      {view === 'import' && <div className={styles.importForm}>
        <label><span>تأمین‌کننده</span><select value={supplier} onChange={event => setSupplier(event.target.value)} disabled={hasLocalUpload}><option value="hamgam">همگام</option><option value="mehrkhah">مهرخواه</option><option value="barazesh">برازش</option></select></label>
        <label><span>نوع فایل</span><select value="csv" disabled aria-label="نوع فایل"><option value="csv">CSV</option></select></label>
        <label className={styles.filePicker}><span><strong>{filename || 'فایلی انتخاب نشده'}</strong><small>خروجی CSV ابزار استخراج PDF</small></span><span className={styles.chooseFile}><Upload size={16}/>انتخاب فایل دیگر</span><input type="file" accept=".csv,text/csv" onChange={event => { void loadFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }}/></label>
        <div className={styles.stats} aria-live="polite"><article><strong>{stats.total.toLocaleString('fa-IR')}</strong><span>کل ردیف‌ها</span></article><article><strong>{stats.needsReview.toLocaleString('fa-IR')}</strong><span>قابل بررسی</span></article><article><strong>{stats.issues.toLocaleString('fa-IR')}</strong><span>مبهم</span></article></div>
        <p className={styles.note}>تطبیق قطعه فقط ارتباط ردیف PDF با محصول را ذخیره می‌کند؛ قیمت فروش محصول تغییر نمی‌کند.</p>
      </div>}
      {view === 'drafts' && <div className={styles.viewIntro}><strong>پیش‌نویس‌های ذخیره‌شده</strong><span>{stats.total.toLocaleString('fa-IR')} ردیف دریافت شد</span></div>}
      {view === 'history' && <div className={styles.importHistory}>
        {loading ? <p role="status">در حال دریافت سوابق ورود…</p> : !importGroups.length ? <p>هنوز فایلی وارد نشده است.</p> : importGroups.map(group => <article key={group.sourceFile}><FileText size={19}/><div><strong>{group.sourceFile || 'فایل بدون نام'}</strong><small>{suppliers[group.supplier] ?? group.supplier} · {group.latest ? formatTehranDateTime(group.latest) : 'تاریخ نامشخص'}</small></div><span>{group.items.length.toLocaleString('fa-IR')} ردیف</span></article>)}
      </div>}
    </section>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {saveMessage && <p role="status" className={styles.saved}>{saveMessage}</p>}
    {view !== 'history' && <section className={styles.panel}>
      <nav className={styles.tabs} role="tablist" aria-label="وضعیت تطبیق قیمت‌ها"><button type="button" role="tab" aria-selected={reviewTab === 'review'} className={reviewTab === 'review' ? styles.activeTab : ''} onClick={() => setReviewTab('review')}>نیازمند بررسی <span>{stats.needsReview.toLocaleString('fa-IR')}</span></button><button type="button" role="tab" aria-selected={reviewTab === 'matched'} className={reviewTab === 'matched' ? styles.activeTab : ''} onClick={() => setReviewTab('matched')}>تطبیق‌شده <span>{stats.matched.toLocaleString('fa-IR')}</span></button></nav>
      {loading && !hasLocalUpload ? <p role="status">در حال دریافت ردیف‌ها…</p> : loadError && !hasLocalUpload ? <div role="alert" className={styles.loadError}><span>دریافت ردیف‌های قبلی ناموفق بود: {loadError}</span><button type="button" className={styles.save} onClick={() => setReload(value => value + 1)}>تلاش دوباره</button></div> : rows.length === 0 ? <p className={styles.empty}>فایل CSV خروجی استخراج PDF را انتخاب کنید تا ردیف‌های آن برای بازبینی نمایش داده شوند.</p> : <>
        <div className={styles.toolbar}>
          <label className={styles.search}><Search size={16}/><input type="search" aria-label="جست‌وجوی نام یا کد" placeholder="جست‌وجوی نام یا کد" value={query} onChange={event => setQuery(event.target.value)}/></label>
          <button type="button" className={styles.toolbarButton} onClick={() => setAmountAscending(value => value === null ? true : !value)} aria-label={amountAscending === null ? 'مرتب‌سازی بر اساس قیمت' : amountAscending ? 'مرتب‌شده از کم به زیاد؛ تغییر به زیاد به کم' : 'مرتب‌شده از زیاد به کم؛ تغییر به کم به زیاد'} aria-pressed={amountAscending !== null} title={amountAscending === null ? 'مرتب‌سازی بر اساس قیمت' : amountAscending ? 'قیمت: کم به زیاد' : 'قیمت: زیاد به کم'}>
            <ArrowDownUp size={16}/><span>{amountAscending === null ? 'مرتب‌سازی' : amountAscending ? 'قیمت صعودی' : 'قیمت نزولی'}</span>
          </button>
          <button type="button" className={`${styles.toolbarButton} ${onlyIssues ? styles.toolbarButtonActive : ''}`} onClick={() => setOnlyIssues(value => !value)} aria-pressed={onlyIssues} title="فقط موارد مبهم">
            <SlidersHorizontal size={16}/><span>{onlyIssues ? 'نمایش همه' : 'فقط موارد مبهم'}</span>
          </button>
        </div>
        <div className={styles.scroll}><table><thead><tr><th scope="col">عنوان فایل</th><th scope="col">کد ورودی</th><th scope="col">قیمت خرید (ریال)</th><th scope="col">تطبیق</th>{!hasLocalUpload && <th scope="col">عملیات</th>}</tr></thead><tbody>{filtered.map((row, index) => <tr key={row.id || `${row.supplier_code}-${row.page}-${index}`}>
          <td data-label="عنوان فایل"><strong>{row.description || 'شرح ثبت نشده'}</strong><small>{suppliers[row.supplier] ?? row.supplier} · صفحه {row.page || '—'}{row.status !== 'review' ? ` · ${statuses[row.status] ?? row.status}` : ''}</small></td>
          <td data-label="کد ورودی" dir="ltr">{row.supplier_code || '—'}</td>
          <td data-label="قیمت خرید (ریال)">{row.amount?.trim() ? Number(row.amount).toLocaleString('fa-IR') : '—'}<small>{row.currency === 'IRT' ? 'تومان' : row.currency === 'IRR' ? 'ریال' : 'واحد نامشخص'}</small></td>
          <td data-label="تطبیق">{row.matchedProductId ? <span className={styles.matched}><Check size={14}/>{row.matchedProductName || `محصول #${row.matchedProductId}`}</span> : <span className={styles.unmatched}>نیازمند تطبیق</span>}</td>
          {!hasLocalUpload && <td data-label="عملیات" className={styles.rowActions}><button type="button" className={styles.chooseProduct} disabled={!row.id || matchingId === row.id} onClick={() => setMatchRow(row)}><Link2 size={15}/>{matchingId === row.id ? 'در حال ذخیره…' : row.matchedProductId ? 'تغییر قطعه' : 'انتخاب قطعه'}</button>{row.matchedProductId && <button type="button" className={styles.unmatch} disabled={matchingId !== ''} onClick={() => void matchProduct(row, null)}>لغو تطبیق</button>}<button type="button" className={styles.delete} disabled={!row.id || deletingId !== ''} onClick={() => void deleteDraft(row)}><Trash2 size={14} aria-hidden="true"/>{deletingId === row.id ? 'در حال حذف…' : 'حذف'}</button></td>}
        </tr>)}</tbody></table></div>
        {filtered.length === 0 && <p className={styles.empty}>ردیفی با این فیلتر پیدا نشد.</p>}
        {hasLocalUpload && rows.length > 0 && <div className={styles.previewActions}><span>برای تطبیق محصولات، ابتدا پیش‌نویس‌ها را ذخیره کنید.</span><button type="button" className={styles.save} disabled={saving} onClick={() => void saveDrafts()}><Save size={16}/>{saving ? 'در حال ذخیره…' : 'ذخیره پیش‌نویس‌ها'}</button></div>}
      </>}
    </section>}
    {matchRow && <ProductMatchDialog row={matchRow} onClose={() => setMatchRow(null)} onSelect={product => void matchProduct(matchRow, product.productId)}/>}
  </section>;
}

function ProductMatchDialog({ row, onClose, onSelect }: { row: SupplierRow; onClose: () => void; onSelect: (product: ProductMatch) => void }) {
  const [query, setQuery] = useState(row.supplier_code || row.description);
  const [products, setProducts] = useState<ProductMatch[]>([]);
  const [selected, setSelected] = useState<ProductMatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const search = async () => {
    if (query.trim().length < 2) { setError('نام یا کد قطعه را وارد کنید.'); return; }
    setLoading(true); setError(''); setSelected(null);
    try {
      const list = unwrapList(await api('api/Product/search', { query: { keyword: query.trim(), page: 1, pageSize: 20 } }));
      setProducts(list.map((item: Record<string, unknown>) => ({
        productId: Number(item.productId ?? item.ProductId ?? item.id),
        productName: String(item.productName ?? item.ProductName ?? item.name ?? item.Name ?? 'محصول'),
        productCode: String(item.productCode ?? item.ProductCode ?? ''),
      })).filter((item: ProductMatch) => Number.isSafeInteger(item.productId) && item.productId > 0));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'جست‌وجوی محصول ناموفق بود.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !loading) onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [loading, onClose]);
  return <div className={styles.matchOverlay} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !loading) onClose(); }}><section className={styles.matchDialog} role="dialog" aria-modal="true" aria-labelledby="supplier-match-title"><header><div><h2 id="supplier-match-title">انتخاب قطعه</h2><p>{row.description} · کد تأمین‌کننده {row.supplier_code || '—'}</p></div><button type="button" onClick={onClose} aria-label="بستن"><X size={19}/></button></header><form onSubmit={event => { event.preventDefault(); void search(); }}><label className={styles.search}><Search size={16}/><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="نام یا کد کارنیکس را جست‌وجو کنید"/></label><button type="submit" className={styles.chooseProduct} disabled={loading}>{loading ? 'در حال جست‌وجو…' : 'جست‌وجو'}</button></form>{error && <p className={styles.error} role="alert">{error}</p>}<div className={styles.productResults}>{products.map(product => <button key={product.productId} type="button" className={selected?.productId === product.productId ? styles.selectedProduct : ''} onClick={() => setSelected(product)}><span><strong>{product.productName}</strong><small>{product.productCode || 'بدون کد'} · شناسه {product.productId.toLocaleString('fa-IR')}</small></span>{selected?.productId === product.productId && <Check size={17}/>}</button>)}{!products.length && !loading && !error && <p>نام یا کد قطعه را جست‌وجو کنید.</p>}</div><footer><button type="button" className={styles.save} onClick={onClose}>انصراف</button><button type="button" className={styles.chooseProduct} disabled={!selected} onClick={() => selected && onSelect(selected)}>ثبت تطبیق</button></footer></section></div>;
}
