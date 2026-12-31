'use client';

import styles from './DiscountEditor.module.css';

const formatNumber = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 3 });

function numberValue(value: unknown) {
  if (value == null || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function ShippingSummary({ cost, days, weight }: { cost: unknown; days: unknown; weight: unknown }) {
  const amount = numberValue(cost);
  const deliveryDays = numberValue(days);
  const maxWeight = numberValue(weight);
  const summary = [
    amount == null ? null : `${formatNumber.format(amount)} ریال`,
    deliveryDays == null ? null : deliveryDays === 1 ? 'یک روز' : `${formatNumber.format(deliveryDays)} روز`,
    maxWeight == null ? null : `تا ${formatNumber.format(maxWeight)} کیلوگرم`,
  ].filter(Boolean).join(' · ');

  return <section className={styles.summary} aria-label="خلاصه روش ارسال">
    <h3>خلاصه</h3>
    <p aria-live="polite">{summary || 'هزینه و زمان تحویل را وارد کنید.'}</p>
  </section>;
}

function mask(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return '—';
  const text = String(value).trim();
  if (!text) return '—';
  if (text.length <= 2) return '••••';
  return '•'.repeat(Math.min(6, text.length - 2)) + text.slice(-2);
}

export function PaymentConfiguration({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  let entries: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(value || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      entries = Object.fromEntries(Object.entries(parsed).map(([key, item]) => [key.toLowerCase(), item]));
    }
  } catch {
    // The form reports invalid JSON on submit.
  }

  return <section className={styles.summary} aria-label="تنظیمات درگاه">
    <h3>تنظیمات درگاه</h3>
    <dl>
      <div><dt>شناسه پذیرنده</dt><dd dir="ltr">{mask(entries.merchantid ?? entries.merchantcode)}</dd></div>
      <div><dt>کد پایانه</dt><dd dir="ltr">{mask(entries.terminalid ?? entries.terminalcode)}</dd></div>
      <div><dt>وضعیت بررسی اتصال</dt><dd>بررسی نشده</dd></div>
    </dl>
    <details>
      <summary>ویرایش JSON</summary>
      <label><span>پیکربندی JSON</span>
        <textarea dir="ltr" rows={7} spellCheck={false} value={value} onChange={event => onChange(event.target.value)} />
      </label>
    </details>
  </section>;
}
