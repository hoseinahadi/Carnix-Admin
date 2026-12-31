'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, unwrapData, unwrapList } from '@/lib/api';
import { tehranDateKey } from '@/lib/tehran-date';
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
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}
function shiftDate(date: Date, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}
function saturdayOf(date: Date) {
  return shiftDate(date, -((date.getUTCDay() + 1) % 7));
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
  const [items, setItems] = useState<Booking[]>([]);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [vehicleImages, setVehicleImages] = useState<VehicleImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const todayKey = tehranDateKey();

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
  const weekStart = useMemo(() => saturdayOf(new Date(`${todayKey}T12:00:00Z`)), [todayKey]);
  const weekDays = useMemo(() => Array.from({ length: 5 }, (_, index) => shiftDate(weekStart, index)), [weekStart]);
  const fromDate = view === 'today' ? todayKey : dateKey(weekDays[0]);
  const toDate = view === 'today' ? todayKey : dateKey(weekDays[weekDays.length - 1]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await api<{ data?: { items?: Booking[]; hasMore?: boolean }; items?: Booking[]; hasMore?: boolean }>('api/admin/mechanic-bookings', {
        query: { from: fromDate, to: toDate }, signal,
      });
      const result = unwrapData(response) as { items?: Booking[]; hasMore?: boolean };
      setItems(Array.isArray(result?.items) ? result.items : []);
      if (result?.hasMore) setError('بیش از ۵۰۰ نوبت در این بازه وجود دارد؛ بازه را کوچک‌تر کنید یا جست‌وجو کنید.');
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'بارگذاری نوبت‌ها ناموفق بود.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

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
    `${shortDate.format(new Date(`${dateKey(weekDays[0])}T12:00:00Z`))} تا ${shortDate.format(new Date(`${dateKey(weekDays[4])}T12:00:00Z`))} ${new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', timeZone: 'UTC' }).format(new Date(`${dateKey(weekDays[4])}T12:00:00Z`))}`;

  return <main className={styles.workspace} dir="rtl">
    <section className={styles.card} aria-labelledby="schedule-heading">
      {view === 'week' && <div className={styles.cardHeader}><h2 id="schedule-heading">هفته {headingDate} · نوبت‌های ثبت‌شده در سایت</h2></div>}
      {view === 'today' && <h1 className={styles.srOnly} id="schedule-heading">برنامه امروز تعمیرکار</h1>}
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
