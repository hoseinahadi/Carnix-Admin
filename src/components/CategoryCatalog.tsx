'use client';

import { useState } from 'react';
import { ArrowDownUp, ChevronLeft, Eye, Filter, FolderTree, PackagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { CatalogDropdown, type DropdownOption } from './CatalogDropdown';
import catalog from './ProductListControls.module.css';
import styles from './CategoryCatalog.module.css';

const statuses = [['', 'همه'], ['active', 'فعال'], ['inactive', 'غیرفعال']] as const;
export type CategoryStatus = (typeof statuses)[number][0];
export type CategorySort = 'order' | 'name' | 'newest';
type ReferenceVariant = 'category' | 'brand' | 'feature' | 'category-feature' | 'feature-option' | 'tag' | 'sku' | 'order-status';
type Props = {
  query: string;
  onQuery: (value: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  status: CategoryStatus;
  counts: Record<CategoryStatus, number> | null;
  onStatus: (value: CategoryStatus) => void;
  sort: CategorySort;
  onSort: (value: CategorySort) => void;
  variant?: ReferenceVariant;
  filterValue: string;
  options: DropdownOption[];
  onFilter: (value: string) => void;
  onCreate: () => void;
  createDisabled?: boolean;
};

const sorts: Array<[CategorySort, string]> = [['order', 'ترتیب نمایش'], ['name', 'نام الفبایی'], ['newest', 'جدیدترین']];

export function CategoryCatalogControls({ query, onQuery, searchRef, status, counts, onStatus, sort, onSort, variant = 'category', filterValue, options, onFilter, onCreate, createDisabled }: Props) {
  const [dialog, setDialog] = useState<'filter' | 'sort' | null>(null);
  const [draftFilter, setDraftFilter] = useState(filterValue);
  const [draftSort, setDraftSort] = useState(sort);
  const close = () => setDialog(null);
  const dialogRef = useDialogFocus<HTMLFormElement>(Boolean(dialog), close);
  const messages = {
    brand: { title: 'برندها', add: 'افزودن برند', label: 'کشور سازنده', placeholder: 'همه کشورها' },
    category: { title: 'دسته‌بندی‌ها', add: 'افزودن دسته‌بندی', label: 'نمایش زیرگروه‌های', placeholder: 'ریشه' },
    feature: { title: 'ویژگی‌ها', add: 'افزودن ویژگی', label: 'نوع داده', placeholder: 'همه نوع‌ها' },
    'category-feature': { title: 'ویژگی‌های دسته', add: 'افزودن ویژگی دسته', label: 'دسته‌بندی', placeholder: 'همه دسته‌ها' },
    'feature-option': { title: 'گزینه‌های ویژگی', add: 'گزینه جدید', label: '', placeholder: '' },
    tag: { title: 'برچسب‌ها', add: 'افزودن برچسب', label: '', placeholder: '' },
    sku: { title: 'تنوع و SKU', add: 'تنوع جدید', label: '', placeholder: '' },
    'order-status': { title: 'چرخه وضعیت سفارش', add: 'وضعیت جدید', label: 'وضعیت نهایی', placeholder: 'همه وضعیت‌ها' },
  }[variant];
  const optionList = variant === 'feature-option';
  const simple = optionList || variant === 'tag' || variant === 'sku';
  const searchLabel = optionList ? 'جست‌وجوی گزینه' : variant === 'sku' ? 'کد SKU یا مشخصات' :
    variant === 'order-status' ? 'عنوان یا کد وضعیت' : 'جست‌وجوی نام یا شناسه';
  const allLabel = optionList ? 'گزینه‌ها' : variant === 'sku' ? 'تنوع‌ها' : 'همه';

  return <>
    <h1 className={catalog.srOnly}>{messages.title}</h1>
    {variant !== 'order-status' && <div className={catalog.views} role="group" aria-label={'وضعیت ' + messages.title}>
      {statuses.filter(([value]) => variant !== 'tag' || value === '').map(([value, name]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => onStatus(value)}>
        {value === '' ? allLabel : name}{counts && <b>{counts[value].toLocaleString('fa-IR')}</b>}
      </button>)}
    </div>}
    <div className={catalog.toolbar}>
      <div className={catalog.search}>
        <Search size={17} aria-hidden="true" />
        <input ref={searchRef} type="search" value={query} onChange={event => onQuery(event.target.value)} placeholder={searchLabel} aria-label={searchLabel} aria-keyshortcuts="/" />
        {query ? <button type="button" aria-label="پاک کردن جست‌وجو" onClick={() => onQuery('')}><X size={15} /></button> : <kbd aria-hidden="true">/</kbd>}
      </div>
      <div className={catalog.tools}>
        {!simple && <button type="button" aria-label="فیلترها" title="فیلترها" data-active={Boolean(filterValue)} onClick={() => { setDraftFilter(filterValue); setDialog('filter'); }}><Filter size={17} /></button>}
        {!simple && <button type="button" aria-label="مرتب‌سازی" title="مرتب‌سازی" data-active={sort !== 'order'} onClick={() => { setDraftSort(sort); setDialog('sort'); }}><ArrowDownUp size={17} /></button>}
        <button type="button" className={catalog.add} disabled={createDisabled} onClick={onCreate}><Plus size={18} aria-hidden="true" />{messages.add}</button>
      </div>
    </div>
    {dialog && <div className={catalog.backdrop} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <form className={catalog.dialog} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="category-filter-title"
        onSubmit={event => { event.preventDefault(); if (dialog === 'filter') onFilter(draftFilter); else onSort(draftSort); close(); }}>
        <header><h2 id="category-filter-title">{(dialog === 'filter' ? 'فیلتر ' : 'مرتب‌سازی ') + messages.title}</h2><button type="button" onClick={close} aria-label="بستن"><X size={18} /></button></header>
        <div className={catalog.dialogBody}>
          {dialog === 'filter' ? <CatalogDropdown label={messages.label} placeholder={messages.placeholder} searchable value={draftFilter}
            options={[{ value: '', label: messages.placeholder }, ...options]} onChange={setDraftFilter} /> : sorts.map(([value, label]) =>
            <label key={value} className={catalog.choice}><input type="radio" name="category-sort" checked={draftSort === value} onChange={() => setDraftSort(value)} />{label}</label>)}
        </div>
        <footer><button type="submit" className={catalog.add}>اعمال</button><button type="button" onClick={close}>انصراف</button></footer>
      </form>
    </div>}
  </>;
}

type ReferenceRow = { id: number; name: string; active?: boolean; summary: string; order?: number; price?: number; stock?: number; hasChildren?: boolean; icon?: React.ReactNode };

export function CategoryCatalogTable({ rows, variant = 'category', onBrowse, onEdit, onDetails, onDelete, onAssign }: {
  rows: ReferenceRow[];
  variant?: ReferenceVariant;
  onBrowse?: (id: number) => void;
  onEdit: (id: number) => void;
  onDetails: (id: number) => void;
  onDelete: (id: number) => void;
  onAssign?: (id: number) => void;
}) {
  const labels = { brand: ['برند', 'برندها'], category: ['دسته‌بندی', 'دسته‌بندی‌ها'], feature: ['ویژگی', 'ویژگی‌ها'], 'category-feature': ['ویژگی دسته', 'ویژگی‌های دسته'], 'feature-option': ['گزینه', 'گزینه‌های ویژگی'], tag: ['برچسب', 'برچسب‌ها'], sku: ['کد تنوع', 'تنوع‌ها'], 'order-status': ['عنوان', 'وضعیت‌های سفارش'] }[variant];
  const optionList = variant === 'feature-option';
  const skuList = variant === 'sku';
  const orderStatusList = variant === 'order-status';
  const summaryLabel = optionList ? 'ویژگی' : skuList ? 'مشخصات تنوع' : orderStatusList ? 'کد' : 'مشخصات';
  return <table className={styles.table} aria-label={'فهرست ' + labels[1]}>
    <thead><tr><th scope="col">{labels[0]}</th><th scope="col">{summaryLabel}</th>{(optionList || orderStatusList) && <th scope="col">ترتیب</th>}{skuList && <><th scope="col">قیمت (ریال)</th><th scope="col">موجودی</th></>}{variant !== 'tag' && <th scope="col">{orderStatusList ? 'وضعیت نهایی' : 'وضعیت'}</th>}<th scope="col"><span className={catalog.srOnly}>عملیات</span></th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>
      <td className={styles.identity}><button type="button" className={styles.open} onClick={() => row.hasChildren && onBrowse ? onBrowse(row.id) : onDetails(row.id)}>
        {row.icon ?? (variant !== 'brand' && <span className={styles.icon}><FolderTree size={20} aria-hidden="true" /></span>)}
        <span><b dir={skuList ? 'ltr' : undefined}>{row.name}</b>{!skuList && !orderStatusList && <small>شناسه {row.id.toLocaleString('fa-IR')}</small>}</span>
        {row.hasChildren && <ChevronLeft size={16} aria-hidden="true" />}
      </button></td>
      <td className={styles.count}>{(optionList || skuList || orderStatusList) && <small className={styles.mobileLabel}>{summaryLabel}</small>}{orderStatusList ? <bdi>{row.summary}</bdi> : row.summary}</td>
      {(optionList || orderStatusList) && <td><small className={styles.mobileLabel}>ترتیب</small>{row.order?.toLocaleString('fa-IR') ?? '—'}</td>}
      {skuList && <><td><small className={styles.mobileLabel}>قیمت (ریال)</small>{row.price?.toLocaleString('fa-IR') ?? '—'}</td><td><small className={styles.mobileLabel}>موجودی</small>{row.stock?.toLocaleString('fa-IR') ?? '—'}</td></>}
      {variant !== 'tag' && <td>{orderStatusList && <small className={styles.mobileLabel}>وضعیت نهایی</small>}<span className={styles.status} data-active={row.active}>{orderStatusList ? row.active ? 'بله' : 'خیر' : row.active ? 'فعال' : 'غیرفعال'}</span></td>}
      <td className={styles.rowActions}><div>
        {onAssign && <button type="button" aria-label={`تخصیص قطعه به ${row.name}`} title="تخصیص قطعه" onClick={() => onAssign(row.id)}><PackagePlus size={16} /></button>}
        <button type="button" aria-label={`جزئیات ${row.name}`} title="جزئیات" onClick={() => onDetails(row.id)}><Eye size={16} /></button>
        <button type="button" aria-label={`ویرایش ${row.name}`} title="ویرایش" onClick={() => onEdit(row.id)}><Pencil size={16} /></button>
        <button type="button" aria-label={`حذف ${row.name}`} title="حذف" onClick={() => onDelete(row.id)}><Trash2 size={16} /></button>
      </div></td>
    </tr>)}</tbody>
  </table>;
}
