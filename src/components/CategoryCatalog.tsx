'use client';

import { useState } from 'react';
import { ArrowDownUp, ChevronLeft, Eye, Filter, FolderTree, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { CatalogDropdown, type DropdownOption } from './CatalogDropdown';
import catalog from './ProductListControls.module.css';
import styles from './CategoryCatalog.module.css';

const statuses = [['', 'همه'], ['active', 'فعال'], ['inactive', 'غیرفعال']] as const;
export type CategoryStatus = (typeof statuses)[number][0];
export type CategorySort = 'order' | 'name' | 'newest';
type Props = {
  query: string;
  onQuery: (value: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  status: CategoryStatus;
  counts: Record<CategoryStatus, number> | null;
  onStatus: (value: CategoryStatus) => void;
  sort: CategorySort;
  onSort: (value: CategorySort) => void;
  parent: string;
  options: DropdownOption[];
  onParent: (id: string) => void;
  onCreate: () => void;
};

const sorts: Array<[CategorySort, string]> = [['order', 'ترتیب نمایش'], ['name', 'نام الفبایی'], ['newest', 'جدیدترین']];

export function CategoryCatalogControls({ query, onQuery, searchRef, status, counts, onStatus, sort, onSort, parent, options, onParent, onCreate }: Props) {
  const [dialog, setDialog] = useState<'filter' | 'sort' | null>(null);
  const [draftParent, setDraftParent] = useState(parent);
  const [draftSort, setDraftSort] = useState(sort);
  const close = () => setDialog(null);
  const dialogRef = useDialogFocus<HTMLFormElement>(Boolean(dialog), close);

  return <>
    <h1 className={catalog.srOnly}>دسته‌بندی‌ها</h1>
    <div className={catalog.views} role="group" aria-label="وضعیت دسته‌بندی‌ها">
      {statuses.map(([value, name]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => onStatus(value)}>
        {name}{counts && <b>{counts[value].toLocaleString('fa-IR')}</b>}
      </button>)}
    </div>
    <div className={catalog.toolbar}>
      <div className={catalog.search}>
        <Search size={17} aria-hidden="true" />
        <input ref={searchRef} type="search" value={query} onChange={event => onQuery(event.target.value)} placeholder="جست‌وجوی نام یا شناسه" aria-label="جست‌وجوی نام یا شناسه" aria-keyshortcuts="/" />
        {query ? <button type="button" aria-label="پاک کردن جست‌وجو" onClick={() => onQuery('')}><X size={15} /></button> : <kbd aria-hidden="true">/</kbd>}
      </div>
      <div className={catalog.tools}>
        <button type="button" aria-label="فیلترها" title="فیلترها" data-active={Boolean(parent)} onClick={() => { setDraftParent(parent); setDialog('filter'); }}><Filter size={17} /></button>
        <button type="button" aria-label="مرتب‌سازی" title="مرتب‌سازی" data-active={sort !== 'order'} onClick={() => { setDraftSort(sort); setDialog('sort'); }}><ArrowDownUp size={17} /></button>
        <button type="button" className={catalog.add} onClick={onCreate}><Plus size={18} aria-hidden="true" /> افزودن دسته‌بندی</button>
      </div>
    </div>
    {dialog && <div className={catalog.backdrop} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <form className={catalog.dialog} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="category-filter-title"
        onSubmit={event => { event.preventDefault(); if (dialog === 'filter') onParent(draftParent); else onSort(draftSort); close(); }}>
        <header><h2 id="category-filter-title">{dialog === 'filter' ? 'فیلتر دسته‌بندی‌ها' : 'مرتب‌سازی دسته‌بندی‌ها'}</h2><button type="button" onClick={close} aria-label="بستن"><X size={18} /></button></header>
        <div className={catalog.dialogBody}>
          {dialog === 'filter' ? <CatalogDropdown label="نمایش زیرگروه‌های" placeholder="ریشه" searchable value={draftParent}
            options={[{ value: '', label: 'ریشه' }, ...options]} onChange={setDraftParent} /> : sorts.map(([value, label]) =>
            <label key={value} className={catalog.choice}><input type="radio" name="category-sort" checked={draftSort === value} onChange={() => setDraftSort(value)} />{label}</label>)}
        </div>
        <footer><button type="submit" className={catalog.add}>اعمال</button><button type="button" onClick={close}>انصراف</button></footer>
      </form>
    </div>}
  </>;
}

type CategoryRow = { id: number; name: string; active: boolean; children: number; products: number | null };

export function CategoryCatalogTable({ rows, onBrowse, onEdit, onDetails, onDelete }: {
  rows: CategoryRow[];
  onBrowse: (id: number) => void;
  onEdit: (id: number) => void;
  onDetails: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  return <table className={styles.table} aria-label="فهرست دسته‌بندی‌ها">
    <thead><tr><th scope="col">دسته‌بندی</th><th scope="col">مشخصات</th><th scope="col">وضعیت</th><th scope="col"><span className={catalog.srOnly}>عملیات</span></th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>
      <td className={styles.identity}><button type="button" className={styles.open} onClick={() => row.children ? onBrowse(row.id) : onDetails(row.id)}>
        <span className={styles.icon}><FolderTree size={20} aria-hidden="true" /></span>
        <span><b>{row.name}</b><small>شناسه {row.id.toLocaleString('fa-IR')}</small></span>
        {row.children > 0 && <ChevronLeft size={16} aria-hidden="true" />}
      </button></td>
      <td className={styles.count}>{row.children.toLocaleString('fa-IR')} زیرگروه{row.products !== null && <> · {row.products.toLocaleString('fa-IR')} قطعه</>}</td>
      <td><span className={styles.status} data-active={row.active}>{row.active ? 'فعال' : 'غیرفعال'}</span></td>
      <td className={styles.rowActions}><div>
        <button type="button" aria-label={`جزئیات ${row.name}`} title="جزئیات" onClick={() => onDetails(row.id)}><Eye size={16} /></button>
        <button type="button" aria-label={`ویرایش ${row.name}`} title="ویرایش" onClick={() => onEdit(row.id)}><Pencil size={16} /></button>
        <button type="button" aria-label={`حذف ${row.name}`} title="حذف" onClick={() => onDelete(row.id)}><Trash2 size={16} /></button>
      </div></td>
    </tr>)}</tbody>
  </table>;
}
