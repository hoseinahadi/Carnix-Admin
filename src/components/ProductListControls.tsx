'use client';

import { useState } from 'react';
import { ArrowDownUp, Columns3, Filter, Plus, Search, X } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { CatalogDropdown, type DropdownOption } from './CatalogDropdown';
import styles from './ProductListControls.module.css';

export const productViews = [
  ['all', 'همه'], ['available', 'موجود'], ['low', 'کم‌موجود'], ['empty', 'ناموجود'],
  ['inactive', 'غیرفعال'], ['featured', 'ویژه'],
] as const;
export const productColumns = [
  ['category', 'دسته‌بندی'], ['brand', 'برند'], ['vehicles', 'خودروهای سازگار'],
  ['price', 'قیمت پایه'], ['stock', 'موجودی'], ['status', 'وضعیت'],
] as const;
export type ProductColumn = (typeof productColumns)[number][0];
export type ProductFilters = { brandId: string; categoryId: string; stock: string; sortBy: string };

type Props = {
  filters: ProductFilters;
  onFilters: (next: ProductFilters) => void;
  categories: DropdownOption[];
  brands: DropdownOption[];
  counts?: Record<string, number>;
  columns: ProductColumn[];
  onColumns: (columns: ProductColumn[]) => void;
  query: string;
  onQuery: (query: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onCreate: () => void;
};

const sortOptions = [
  { value: 'newest', label: 'جدیدترین' }, { value: 'cheapest', label: 'ارزان‌ترین' },
  { value: 'expensive', label: 'گران‌ترین' }, { value: 'name', label: 'نام قطعه' },
];

export function ProductListControls(props: Props) {
  const { filters, onFilters, categories, brands, counts, columns, onColumns, query, onQuery, searchRef, onCreate } = props;
  const [dialog, setDialog] = useState<'filter' | 'sort' | 'columns' | null>(null);
  const [draft, setDraft] = useState(filters);
  const [draftColumns, setDraftColumns] = useState(columns);
  const close = () => setDialog(null);
  const dialogRef = useDialogFocus<HTMLFormElement>(dialog !== null, close);
  const title = dialog === 'filter' ? 'فیلتر قطعات' : dialog === 'sort' ? 'مرتب‌سازی قطعات' : 'ستون‌های جدول';

  function open(type: NonNullable<typeof dialog>) {
    setDraft(filters);
    setDraftColumns(columns);
    setDialog(type);
  }

  return <>
    <h1 className={styles.srOnly}>قطعات</h1>
    <div className={styles.views} role="group" aria-label="وضعیت قطعات">
      {productViews.map(([value, label]) => <button key={value} type="button" aria-pressed={(filters.stock || 'all') === value}
        onClick={() => onFilters({ ...filters, stock: value === 'all' ? '' : value })}>
        {label}{typeof counts?.[value] === 'number' && <b>{counts[value].toLocaleString('fa-IR')}</b>}
      </button>)}
    </div>
    <div className={styles.toolbar}>
      <div className={styles.search}>
        <Search size={17} aria-hidden="true" />
        <input ref={searchRef} type="search" maxLength={200} value={query} onChange={event => onQuery(event.target.value)} placeholder="جست‌وجوی نام قطعه، کد، برند یا خودرو" aria-label="جست‌وجوی قطعات" aria-keyshortcuts="/" />
        {query ? <button type="button" onClick={() => onQuery('')} aria-label="پاک کردن جست‌وجو"><X size={15} /></button> : <kbd aria-hidden="true">/</kbd>}
      </div>
      <div className={styles.tools}>
        <button type="button" aria-label="فیلترها" title="فیلترها" data-active={Boolean(filters.categoryId || filters.brandId)} onClick={() => open('filter')}><Filter size={17} /></button>
        <button type="button" aria-label="مرتب‌سازی" title="مرتب‌سازی" data-active={filters.sortBy !== 'newest'} onClick={() => open('sort')}><ArrowDownUp size={17} /></button>
        <button type="button" aria-label="نمایش ستون‌ها" title="نمایش ستون‌ها" data-active={columns.length !== productColumns.length} onClick={() => open('columns')}><Columns3 size={17} /></button>
        <button type="button" className={styles.add} onClick={onCreate}><Plus size={18} aria-hidden="true" /> افزودن قطعه</button>
      </div>
    </div>
    {dialog && <div className={styles.backdrop} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <form className={styles.dialog} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="product-list-dialog-title"
        onSubmit={event => { event.preventDefault(); if (dialog === 'columns') onColumns(draftColumns); else onFilters(draft); close(); }}>
        <header><h2 id="product-list-dialog-title">{title}</h2><button type="button" aria-label="بستن" onClick={close}><X size={18} /></button></header>
        <div className={styles.dialogBody}>
          {dialog === 'filter' && <>
            <CatalogDropdown label="دسته‌بندی" placeholder="همه دسته‌ها" value={draft.categoryId} options={[{ value: '', label: 'همه دسته‌ها' }, ...categories]} searchable onChange={categoryId => setDraft(current => ({ ...current, categoryId }))} />
            <CatalogDropdown label="برند" placeholder="همه برندها" value={draft.brandId} options={[{ value: '', label: 'همه برندها' }, ...brands]} searchable onChange={brandId => setDraft(current => ({ ...current, brandId }))} />
          </>}
          {dialog === 'sort' && sortOptions.map(option => <label className={styles.choice} key={option.value}>
            <input type="radio" name="catalog-sort" checked={draft.sortBy === option.value} onChange={() => setDraft(current => ({ ...current, sortBy: option.value }))} />{option.label}
          </label>)}
          {dialog === 'columns' && productColumns.map(([key, label]) => <label className={styles.choice} key={key}>
            <input type="checkbox" checked={draftColumns.includes(key)} onChange={event => setDraftColumns(current => event.target.checked ? [...current, key] : current.filter(column => column !== key))} />{label}
          </label>)}
        </div>
        <footer>
          <button type="submit" className={styles.add}>اعمال</button>
          <button type="button" onClick={close}>انصراف</button>
          {dialog === 'filter' && <button type="button" onClick={() => setDraft(current => ({ ...current, categoryId: '', brandId: '' }))}>پاک کردن فیلترها</button>}
        </footer>
      </form>
    </div>}
  </>;
}
