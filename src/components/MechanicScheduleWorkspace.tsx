'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, unwrapList } from '@/lib/api';
import { AdminImage } from './AdminImage';
import styles from './MechanicScheduleWorkspace.module.css';

type Booking = {
  mechanicBookingId: number;
  mechanicProfileId: number;
  userId: number;
  service: string;
  appointmentDate: string;
  vehicle: string;
  status: string;
  createdAt: string;
  mechanicName: string;
  mechanicShop: string;
  customerName: string;
  customerPhone: string;
};

type View = 'today' | 'week';
type VehicleImage = { name: string; makeName: string; imageUrl: string };
const faDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const faTime = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const statusLabels: Record<string, string> = { pending: 'رزرو جدید', confirmed: 'تأییدشده', cancelled: 'لغوشده', completed: 'انجام‌شده' };

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function dateFromKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
function shiftDate(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
function saturdayOf(date: Date) {
  return shiftDate(date, -((date.getDay() + 1) % 7));
}
function displayDate(value: string) {
  const key = value.slice(0, 10);
  const date = shortDate.format(new Date(`${key}T12:00:00Z`));
  const time = appointmentTime(value);
  return time === 'ساعت ثبت نشده' ? date : `${date} · ${time}`;
}
function appointmentTime(value: string) {
  const raw = value.slice(11, 16);
  if (!/^\d{2}:\d{2}$/.test(raw) || raw === '00:00') return 'ساعت ثبت نشده';
  return faTime.format(new Date(`2000-01-01T${raw}:00Z`));
}
function statusOf(value: string) {
  return statusLabels[value.toLowerCase()] ?? value;
}
function vehicleImageFor(vehicle: string, options: VehicleImage[]) {
  const normalize = (value: string) => value.toLocaleLowerCase('fa-IR').replace(/[\s\u200c_\-ـ]+/g, '').replace(/[()،,]/g, '');
  const normalizedVehicle = normalize(vehicle);
  return options.map(option => {
    const model = normalize(option.name);
    const makeAndModel = normalize(`${option.makeName}${option.name}`);
    const score = makeAndModel.length > 0 && normalizedVehicle.includes(makeAndModel)
      ? makeAndModel.length + 100
      : model.length > 1 && normalizedVehicle.includes(model) ? model.length : 0;
    return { score, imageUrl: option.imageUrl };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score)[0]?.imageUrl ?? '';
}

export function MechanicScheduleWorkspace({ view }: { view: View }) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [items, setItems] = useState<Booking[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Booking | null>(null);
  const [vehicleImages, setVehicleImages] = useState<VehicleImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const todayKey = dateKey(new Date());

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      api('api/admin/catalog-settings/vehicle-models'),
      api('api/admin/catalog-settings/vehicle-makes'),
    ]).then(([modelsResult, makesResult]) => {
      if (!active || modelsResult.status !== 'fulfilled' || makesResult.status !== 'fulfilled') return;
      const makes = new Map(unwrapList(makesResult.value).map((make: Record<string, unknown>) => [
        Number(make.vehicleMakeId ?? make.VehicleMakeId), String(make.name ?? make.Name ?? ''),
      ]));
      const images = unwrapList(modelsResult.value).flatMap((model: Record<string, unknown>) => {
        const name = String(model.name ?? model.Name ?? '').trim();
        const imageUrl = String(model.imageUrl ?? model.ImageUrl ?? '').trim();
        const makeName = makes.get(Number(model.vehicleMakeId ?? model.VehicleMakeId));
        return name && imageUrl ? [{ name, makeName: String(makeName ?? ''), imageUrl }] : [];
      });
      if (active) setVehicleImages(images);
    });
    return () => { active = false; };
  }, []);
  const weekStart = useMemo(() => saturdayOf(anchor), [anchor]);
  const weekDays = useMemo(() => Array.from({ length: 5 }, (_, index) => shiftDate(weekStart, index)), [weekStart]);
  const fromDate = view === 'today' ? todayKey : dateKey(weekDays[0]);
  const toDate = view === 'today' ? todayKey : dateKey(weekDays[weekDays.length - 1]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const result = await api<{ items?: Booking[]; hasMore?: boolean }>('api/admin/mechanic-bookings', {
        query: { from: fromDate, to: toDate, query: query.trim() || undefined }, signal,
      });
      setItems(Array.isArray(result?.items) ? result.items : []);
      if (result?.hasMore) setError('بیش از ۵۰۰ نوبت در این بازه وجود دارد؛ بازه را کوچک‌تر کنید یا جست‌وجو کنید.');
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'بارگذاری نوبت‌ها ناموفق بود.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [fromDate, query, toDate]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), query ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, view]);

  const grouped = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const day of weekDays) map.set(dateKey(day), []);
    for (const item of items) {
      const key = item.appointmentDate.slice(0, 10);
      map.get(key)?.push(item);
    }
    return map;
  }, [items, weekDays]);
  const nextBooking = useMemo(() => items.find(item => item.status.toLowerCase() === 'pending' || item.status.toLowerCase() === 'confirmed') ?? items[0] ?? null, [items]);
  const laterBookings = useMemo(() => nextBooking ? items.filter(item => item.mechanicBookingId !== nextBooking.mechanicBookingId) : [], [items, nextBooking]);

  const headingDate = view === 'today' ? faDate.format(new Date(`${todayKey}T12:00:00Z`)) :
    `${shortDate.format(new Date(`${dateKey(weekDays[0])}T12:00:00Z`))} تا ${shortDate.format(new Date(`${dateKey(weekDays[4])}T12:00:00Z`))}`;

  return <main className={styles.workspace} dir="rtl">
    <header className={styles.pageHeader}>
      <div><span className={styles.eyebrow}>تعمیرگاه</span><h1>{view === 'today' ? 'برنامه امروز تعمیرکار' : 'تقویم هفتگی تعمیرگاه'}</h1><p>{view === 'today' ? 'نوبت‌های ثبت‌شدهٔ امروز را ببینید و وضعیت رسیدگی را به‌روز کنید.' : 'نوبت‌های تعمیرگاه را در نمای هفتگی مرور و مدیریت کنید.'}</p></div>
      <div className={styles.viewTabs} role="tablist" aria-label="نمای نوبت‌ها">
        <Link href="/admin/repair-today" role="tab" aria-selected={view === 'today'} className={view === 'today' ? styles.activeView : ''}>برنامه امروز</Link>
        <Link href="/admin/repair-calendar" role="tab" aria-selected={view === 'week'} className={view === 'week' ? styles.activeView : ''}>تقویم هفتگی</Link>
      </div>
    </header>

    <section className={styles.card} aria-labelledby="schedule-heading">
      <div className={styles.cardHeader}>
        <div><h2 id="schedule-heading">{view === 'today' ? 'نوبت‌های امروز' : 'نوبت‌های ثبت‌شده در سایت'}</h2><p>{headingDate}</p></div>
        {view === 'week' && <div className={styles.weekControls}>
          <button type="button" onClick={() => setAnchor(value => shiftDate(value, -7))} aria-label="هفته قبل">‹</button>
          <button type="button" onClick={() => setAnchor(new Date())}>هفتهٔ جاری</button>
          <button type="button" onClick={() => setAnchor(value => shiftDate(value, 7))} aria-label="هفته بعد">›</button>
        </div>}
      </div>
      <label className={styles.search}><span aria-hidden="true">⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جست‌وجوی مشتری، خودرو، خدمت یا تعمیرگاه" aria-label="جست‌وجوی نوبت‌ها" /></label>
      {error && <p className={styles.error} role="alert">{error}<button type="button" onClick={() => void load()}>تلاش دوباره</button></p>}

      {view === 'today' ? <div className={styles.todayGrid}>
        <section className={styles.todayPanel}><header><h3>نوبت بعدی</h3><span>{items.length.toLocaleString('fa-IR')} نوبت امروز</span></header>
          {loading ? <p className={styles.empty}>در حال بارگذاری نوبت‌ها…</p> : nextBooking ? <button className={styles.nextBooking} type="button" onClick={() => setSelected(nextBooking)}><span className={styles.bookingCardImage}><AdminImage src={vehicleImageFor(nextBooking.vehicle, vehicleImages)} alt={`تصویر ${nextBooking.vehicle}`} fallbackLabel="تصویر خودرو ثبت نشده" /></span><span className={styles.time}>{nextBooking.vehicle} · {appointmentTime(nextBooking.appointmentDate)}</span><b>{nextBooking.service}</b><div><span>{nextBooking.customerName || `کاربر ${nextBooking.userId}`}</span><span>{nextBooking.mechanicShop || nextBooking.mechanicName}</span></div><em className={`${styles.badge} ${styles[`status_${nextBooking.status.toLowerCase()}`] ?? ''}`}>{statusOf(nextBooking.status)}</em></button> : <p className={styles.empty}>برای امروز نوبتی ثبت نشده است.</p>}
          <Link className={styles.calendarLink} href="/admin/repair-calendar">تقویم هفتگی</Link>
        </section>
        <section className={styles.todayPanel}><header><h3>نوبت‌های امروز</h3><span>برای مشاهده جزئیات، نوبت را انتخاب کنید</span></header>
          {loading ? <p className={styles.empty}>در حال بارگذاری نوبت‌ها…</p> : laterBookings.length ? <div className={styles.todayList}>{laterBookings.map(item => <button className={styles.todayItem} type="button" key={item.mechanicBookingId} onClick={() => setSelected(item)}><span className={styles.bookingCardImage}><AdminImage src={vehicleImageFor(item.vehicle, vehicleImages)} alt={`تصویر ${item.vehicle}`} fallbackLabel="تصویر خودرو ثبت نشده" /></span><span className={styles.time}>{item.vehicle} · {appointmentTime(item.appointmentDate)}</span><span className={styles.bookingMain}><b>{item.service}</b><span>{statusOf(item.status)}</span></span><span className={styles.customer}>{item.customerName || `کاربر ${item.userId}`}</span></button>)}</div> : <p className={styles.empty}>{items.length ? 'نوبت دیگری برای امروز وجود ندارد.' : 'برای امروز نوبتی ثبت نشده است.'}</p>}
        </section>
      </div> : <div className={styles.calendar}>
        {weekDays.map(day => {
          const key = dateKey(day); const dayItems = grouped.get(key) ?? [];
          return <section className={styles.day} key={key} aria-label={shortDate.format(new Date(`${key}T12:00:00Z`))}>
            <header><b>{shortDate.format(new Date(`${key}T12:00:00Z`))}</b><span>{dayItems.length.toLocaleString('fa-IR')} نوبت</span></header>
            {loading ? <p className={styles.dayEmpty}>…</p> : dayItems.length ? dayItems.map(item => <button className={styles.calendarBooking} key={item.mechanicBookingId} type="button" onClick={() => setSelected(item)}><span className={styles.bookingCardImage}><AdminImage src={vehicleImageFor(item.vehicle, vehicleImages)} alt={`تصویر ${item.vehicle}`} fallbackLabel="تصویر خودرو ثبت نشده" /></span><b>{item.vehicle} · {appointmentTime(item.appointmentDate)}</b><span>{item.service}</span><em className={`${styles.badge} ${styles[`status_${item.status.toLowerCase()}`] ?? ''}`}>{statusOf(item.status)}</em></button>) : <p className={styles.dayEmpty}>بدون نوبت</p>}
          </section>;
        })}
      </div>}
    </section>

    {selected && <div className={styles.backdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}><section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="booking-title">
      <header><div><span>جزئیات رزرو</span><h2 id="booking-title">{selected.service}</h2></div><button type="button" onClick={() => setSelected(null)} aria-label="بستن">×</button></header>
      <div className={styles.bookingVehicleImage}><AdminImage src={vehicleImageFor(selected.vehicle, vehicleImages)} alt={`تصویر ${selected.vehicle}`} fallbackLabel="تصویر خودرو ثبت نشده" /></div>
      <dl><div><dt>تاریخ و ساعت</dt><dd>{displayDate(selected.appointmentDate)}</dd></div><div><dt>خودرو</dt><dd>{selected.vehicle}</dd></div><div><dt>مشتری</dt><dd>{selected.customerName || `کاربر ${selected.userId}`}</dd></div><div><dt>وضعیت</dt><dd>{statusOf(selected.status)}</dd></div><div><dt>منبع رزرو</dt><dd>سایت</dd></div></dl>
    </section></div>}
  </main>;
}
