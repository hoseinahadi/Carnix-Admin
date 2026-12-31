'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, unwrapList } from '@/lib/api';
import { ProductScopeHeader } from './ProductScopeHeader';
import { ProductSelection, type ProductHit } from './ProductSelection';
import styles from './PriceHistoryWorkspace.module.scss';

const ranges = [['12', '۱۲ ماه گذشته'], ['6', '۶ ماه گذشته'], ['month', 'ماه جاری']] as const;
type Range = typeof ranges[number][0];
type PriceChange = { at: number; oldPrice: number; newPrice: number };
const dateFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeZone: 'Asia/Tehran' });
const monthFormat = new Intl.DateTimeFormat('fa-IR', { month: 'short', year: 'numeric', timeZone: 'Asia/Tehran' });
const tehranOffset = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tehran', timeZoneName: 'longOffset' });
const persianDay = new Intl.DateTimeFormat('en-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric' });
const day = 86_400_000;

function periodStart(end: number, range: Range) {
  if (range === 'month') {
    const elapsedDays = Number(persianDay.format(end)) - 1;
    const startDay = end - elapsedDays * day;
    const zone = tehranOffset.formatToParts(startDay).find(part => part.type === 'timeZoneName')?.value ?? '';
    const offset = zone.match(/GMT([+-])(\d{2}):(\d{2})/);
    const minutes = offset ? (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === '-' ? -1 : 1) : 0;
    return Math.floor((startDay + minutes * 60_000) / day) * day - minutes * 60_000;
  }
  const start = new Date(end);
  const dayOfMonth = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - Number(range));
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(dayOfMonth, lastDay));
  return start.getTime();
}

function readPriceChange(record: Record<string, unknown>): PriceChange | null {
  const row = Object.fromEntries(Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]));
  const at = Date.parse(String(row.changedat ?? row.changedate ?? ''));
  const oldPrice = Number(row.oldprice);
  const newPrice = Number(row.newprice);
  return row.oldprice != null && row.newprice != null && [at, oldPrice, newPrice].every(Number.isFinite)
    ? { at, oldPrice, newPrice } : null;
}

function HistoryPanel({ product, clear }: { product: ProductHit; clear: () => void }) {
  const { productId } = product;
  const [range, setRange] = useState<Range>('12');
  const [history, setHistory] = useState<PriceChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [end] = useState(Date.now);
  const start = periodStart(end, range);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void api(`api/ProductPricing/${productId}/price-history`, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted)
        setHistory(unwrapList(response).map(readPriceChange).filter((row): row is PriceChange => row !== null).sort((a, b) => a.at - b.at));
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'دریافت سوابق قیمت ناموفق بود.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [productId, reload]);

  const visible = useMemo(() => history.filter(row => row.at >= start && row.at <= end), [history, start, end]);
  const graph = useMemo(() => {
    if (!visible.length) return null;
    const minPrice = visible.reduce((min, row) => Math.min(min, row.oldPrice, row.newPrice), Infinity);
    const maxPrice = visible.reduce((max, row) => Math.max(max, row.oldPrice, row.newPrice), -Infinity);
    const padding = Math.max((maxPrice - minPrice) * .07, maxPrice * .015, 1);
    const low = Math.max(0, minPrice - padding);
    const high = maxPrice + padding;
    const left = 58, right = 874, top = 18, bottom = 219;
    // The history is chronological from left (oldest) to right (newest),
    // matching the date labels and price changes shown below the chart.
    const x = (at: number) => left + (at - start) / Math.max(end - start, 1) * (right - left);
    const y = (price: number) => bottom - (price - low) / (high - low) * (bottom - top);
    const path = `M ${left} ${y(visible[0].oldPrice)} ${visible.map(row => `H ${x(row.at)} V ${y(row.newPrice)}`).join(' ')} H ${right}`;
    return { left, right, top, bottom, path, x, y, low, high };
  }, [visible, start, end]);

  const title = ranges.find(([key]) => key === range)?.[1];
  const tickCount = range === 'month' ? 2 : 5;
  return <>
    <ProductScopeHeader product={product} onChange={clear} />
    <section className={'card ' + styles.panel} aria-label="سابقهٔ قیمت پایه">
      <div className={styles.ranges} role="group" aria-label="بازهٔ تاریخچه قیمت">
        {ranges.map(([key, name]) => <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>{name}</button>)}
      </div>
      {error ? <div className={styles.message} role="alert">{error}<button type="button" className="ghost" onClick={() => setReload(value => value + 1)}>تلاش مجدد</button></div>
        : loading ? <p className={styles.message} role="status">در حال دریافت سوابق قیمت…</p>
        : !graph ? <p className={styles.message}>در این بازه تغییری برای قیمت پایه ثبت نشده است.</p>
        : <>
          <div className={styles.heading}><h2>روند قیمت پایه</h2><span>میلیون ریال</span></div>
          <svg className={styles.chart} viewBox="0 0 900 257" role="img" aria-label={`روند قیمت پایه در ${title}`}>
            <defs><linearGradient id="price-history-area" x2="0" y2="1"><stop stopColor="#7d65bb" stopOpacity=".20" /><stop offset="1" stopColor="#7d65bb" stopOpacity="0.025" /></linearGradient></defs>
            {[0, 1, 2, 3].map(index => {
              const value = graph.high - (graph.high - graph.low) * index / 3;
              const y = graph.y(value);
              return <g key={index}><line x1={graph.left} x2={graph.right} y1={y} y2={y} className={styles.grid} />
                <text x={graph.left - 9} y={y + 4} textAnchor="end" className={styles.axis}>{(value / 1_000_000).toLocaleString('fa-IR', { maximumSignificantDigits: 3 })}</text></g>;
            })}
            <path d={`${graph.path} V ${graph.bottom} H ${graph.right} Z`} fill="url(#price-history-area)" />
            <path d={graph.path} className={styles.line} />
            {visible.map((row, index) => <circle key={`${row.at}-${index}`} cx={graph.x(row.at)} cy={graph.y(row.newPrice)} r="4" className={styles.dot}>
              <title>{dateFormat.format(row.at)} · {row.newPrice.toLocaleString('fa-IR')} ریال</title>
            </circle>)}
            {Array.from({ length: tickCount }, (_, index) => {
              const at = start + (end - start) * index / (tickCount - 1);
              return <text key={index} x={graph.x(at)} y="241" textAnchor={index === 0 ? 'start' : index === tickCount - 1 ? 'end' : 'middle'}
                className={styles.axis}>{range === 'month' ? dateFormat.format(at) : monthFormat.format(at)}</text>;
            })}
          </svg>
          <table className={styles.table} aria-label="تغییرات قیمت پایه">
            <thead><tr><th scope="col">تاریخ</th><th scope="col">قیمت قبلی (ریال)</th><th scope="col">قیمت جدید (ریال)</th><th scope="col">تغییر</th></tr></thead>
            <tbody>{[...visible].reverse().map((row, index) => {
              const diff = row.newPrice - row.oldPrice;
              const rate = row.oldPrice ? Math.abs(diff / row.oldPrice * 100).toLocaleString('fa-IR', { maximumFractionDigits: 2 }) : '';
              const change = diff === 0 ? 'بدون تغییر' : rate ? `${rate}٪ ${diff > 0 ? 'رشد' : 'افت'}` : 'بدون مبنای درصد';
              return <tr key={`${row.at}-${index}`}>
                <td><small>تاریخ</small><time dateTime={new Date(row.at).toISOString()}>{dateFormat.format(row.at)}</time></td>
                <td><small>قیمت قبلی (ریال)</small>{row.oldPrice.toLocaleString('fa-IR')}</td>
                <td><small>قیمت جدید (ریال)</small>{row.newPrice.toLocaleString('fa-IR')}</td>
                <td><small>تغییر</small><span className={diff > 0 ? styles.gain : diff < 0 ? styles.loss : undefined}>{change}</span></td>
              </tr>;
            })}</tbody>
          </table>
        </>}
    </section>
  </>;
}

export function PriceHistoryWorkspace() {
  const router = useRouter();
  const requestedId = Number(useSearchParams().get('productId'));
  return <ProductSelection title="تاریخچه قیمت" initialProductId={Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : undefined}
    onClear={() => router.replace('/admin/priceHistory')}>
    {(product, clear) => <HistoryPanel key={product.productId} product={product} clear={clear} />}
  </ProductSelection>;
}
