'use client';

import { useId, useState } from 'react';
import { Check, ChevronDown, Rows3, X } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import styles from './PageSizePicker.module.css';

type PageSizePickerProps = {
  value: number;
  values: number[];
  onChange: (value: number) => void;
  label?: string;
};

export function PageSizePicker({ value, values, onChange, label = 'ردیف در صفحه' }: PageSizePickerProps) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const dialogRef = useDialogFocus(open, () => setOpen(false));
  const close = () => setOpen(false);

  return <div className={styles.root}>
    <span>{label}</span>
    <button type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      {value.toLocaleString('fa-IR')}<ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div className={styles.backdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <section ref={dialogRef} tabIndex={-1} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header>
          <div><span className={styles.icon}><Rows3 size={18}/></span><div><h2 id={titleId}>تعداد ردیف در صفحه</h2><p>تعداد مواردی را که در هر صفحه می‌بینید انتخاب کنید.</p></div></div>
          <button type="button" className={styles.close} onClick={close} aria-label="بستن"><X size={18}/></button>
        </header>
        <div className={styles.options} role="radiogroup" aria-label="تعداد ردیف در هر صفحه">
          {values.map(size => <button key={size} type="button" role="radio" aria-checked={value === size} className={value === size ? styles.selected : ''} onClick={() => { onChange(size); close(); }}>
            <span><strong>{size.toLocaleString('fa-IR')}</strong><small>ردیف در هر صفحه</small></span>
            <i aria-hidden="true">{value === size && <Check size={15}/>}</i>
          </button>)}
        </div>
        <footer><button type="button" onClick={close}>بستن</button></footer>
      </section>
    </div>}
  </div>;
}
