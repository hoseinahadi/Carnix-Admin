"use client";

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, ArrowLeft, Boxes, CalendarDays, CircleDollarSign, Eye, MessageSquareText, Package, RefreshCw, Send, ShoppingCart, Truck, Users, X } from 'lucide-react';
import { api, unwrapData } from '@/lib/api';
import { tehranDateKey } from '@/lib/tehran-date';
import { AdminImage } from './AdminImage';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import styles from './Dashboard.module.css';

type Json = Record<string, unknown> | unknown[] | null;
type OperationsOverview = { orders: any[]; tickets: any[]; carriers: any[]; openTicketCount: number | null };

const localDateParam = (date = new Date()) => tehranDateKey(date);

function settleWithin<T>(request: Promise<T>, timeoutMs = 12000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('مهلت دریافت اطلاعات این بخش به پایان رسید.')),
      timeoutMs,
    );
    request.then(
      value => { window.clearTimeout(timer); resolve(value); },
      error => { window.clearTimeout(timer); reject(error); },
    );
  });
}

const get = (source: any, key: string) => {
  if (!source || typeof source !== 'object') return undefined;
  if (source[key] !== undefined) return source[key];
  const match = Object.keys(source).find(item => item.toLowerCase() === key.toLowerCase());
  return match ? source[match] : undefined;
};
const money = (value: unknown) => value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString('fa-IR');
const localizeDigits = (value: unknown) => String(value ?? '—').replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
const customerLabel = (record: unknown) => {
  const firstName = String(get(record, 'customerFirstName') ?? '').trim();
  const lastName = String(get(record, 'customerLastName') ?? '').trim();
  const name = [firstName, lastName].filter(Boolean).join(' ');
  return name || `کاربر با شناسهٔ ${get(record, 'userId') ?? 'نامشخص'}`;
};
const date = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tehran' });
};
const time = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
};

const dashboardDate = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full', timeZone: 'Asia/Tehran' });
const persianMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', timeZone: 'Asia/Tehran' });
const persianDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', timeZone: 'Asia/Tehran' });
const chartDate = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const statusNames: Record<string, string> = {
  pending: 'منتظر تأیید', processing: 'در حال پردازش', shipped: 'ارسال شده',
  delivered: 'تحویل‌شده', cancelled: 'لغوشده', canceled: 'لغوشده', completed: 'تکمیل‌شده',
};

function metric(source: Json, key: string): number | null {
  const value = get(source, key);
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

export function Dashboard() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [stats, setStats] = useState<Json>(null);
  const [trends, setTrends] = useState<Json>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState('—');
  const [operationsAvailable, setOperationsAvailable] = useState(false);
  const [operations, setOperations] = useState<OperationsOverview>({ orders: [], tickets: [], carriers: [], openTicketCount: null });
  const [todayBookingCount, setTodayBookingCount] = useState<number | null>(null);
  const [carrierSelections, setCarrierSelections] = useState<Record<number, string>>({});
  const [invitingOrderId, setInvitingOrderId] = useState<number | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [ticketReply, setTicketReply] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);
  const loadSequence = useRef(0);
  const ticketSequence = useRef(0);
  const closeTicket = async () => {
    if (ticketBusy) return;
    if (ticketReply.trim() && !(await confirm({
      title: 'بستن پنجرهٔ تیکت',
      message: 'پاسخی که نوشته‌اید هنوز ارسال نشده است. با بستن پنجره، متن پاسخ دور ریخته می‌شود.',
      confirmLabel: 'بستن و دور ریختن پاسخ',
      danger: true,
    }))) return;
    setSelectedTicket(null);
    setTicketReply('');
  };
  const ticketDialogRef = useDialogFocus<HTMLElement>(Boolean(selectedTicket), () => { void closeTicket(); });

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError('');
    setWarning('');
    try {
      const today = localDateParam();
      const [statsResult, trendsResult, operationsResult, bookingsResult] = await Promise.allSettled([
        settleWithin(api('api/dashboard/stats')),
        settleWithin(api('api/dashboard/trends')),
        settleWithin(api('api/admin/operations/overview', { query: { orderCount: 5, ticketCount: 6 } })),
        settleWithin(api('api/admin/mechanic-bookings', { query: { from: today, to: today } })),
      ]);
      if (sequence !== loadSequence.current) return;
      const failures: string[] = [];
      if (statsResult.status === 'fulfilled') setStats(unwrapData(statsResult.value) as Json);
      else { setStats(null); failures.push('آمار'); }
      if (trendsResult.status === 'fulfilled') setTrends(unwrapData(trendsResult.value) as Json);
      else { setTrends(null); failures.push('روند فروش'); }
      if (operationsResult.status === 'fulfilled') {
        setOperationsAvailable(true);
        const value = unwrapData(operationsResult.value) as Json;
        const orders = get(value, 'orders');
        const tickets = get(value, 'tickets');
        const carriers = get(value, 'carriers');
        setOperations({
          openTicketCount: metric(value, 'openTicketCount'),
          orders: Array.isArray(orders) ? orders : [],
          tickets: Array.isArray(tickets) ? tickets : [],
          carriers: Array.isArray(carriers) ? carriers : [],
        });
      } else {
        setOperationsAvailable(false);
        setOperations({ orders: [], tickets: [], carriers: [], openTicketCount: null });
        failures.push('عملیات سفارش و پشتیبانی');
      }
      if (bookingsResult.status === 'fulfilled') {
        const value = unwrapData(bookingsResult.value) as Json;
        const items = get(value, 'items');
        setTodayBookingCount(Array.isArray(items)
          ? items.filter(item => String(get(item, 'status') ?? '').toLowerCase() === 'pending').length
          : null);
      } else {
        setTodayBookingCount(null);
        failures.push('رزروهای تعمیرگاه');
      }
      const successCount = 4 - failures.length;
      if (!successCount) setError('ارتباط با سرویس‌های داشبورد برقرار نشد.');
      else if (failures.length) setWarning(`بخش‌های ${failures.join('، ')} موقتاً دریافت نشدند؛ سایر بخش‌ها همچنان قابل استفاده‌اند.`);
    } catch (cause) {
      if (sequence !== loadSequence.current) return;
      setError(cause instanceof Error ? cause.message : 'خطا در ارتباط با API داشبورد');
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
        setUpdatedAt(new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }));
      }
    }
  }, []);

  const inviteCarrier = async (orderId: number) => {
    const carrierId = Number(carrierSelections[orderId]);
    if (!carrierId || invitingOrderId !== null) return;
    setInvitingOrderId(orderId);
    try {
      const response = await api<any>(`api/admin/operations/orders/${orderId}/invite-carrier`, { method: 'POST', body: { carrierId } });
      show(response?.message || 'دعوت‌نامه برای پیک ارسال شد.');
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'دعوت پیک انجام نشد.', 'error'); }
    finally { setInvitingOrderId(null); }
  };

  const openTicket = async (ticketId: number, preserveReply = false) => {
    const sequence = ++ticketSequence.current;
    try {
      const ticket = unwrapData(await api(`api/admin/operations/tickets/${ticketId}`));
      if (sequence !== ticketSequence.current) return;
      setSelectedTicket(ticket);
      if (!preserveReply) setTicketReply('');
    }
    catch (cause) { if (sequence === ticketSequence.current) show(cause instanceof Error ? cause.message : 'دریافت تیکت انجام نشد.', 'error'); }
  };

  const sendTicketReply = async () => {
    if (!selectedTicket || !ticketReply.trim() || ticketBusy) return;
    setTicketBusy(true);
    try {
      await api(`api/admin/operations/tickets/${get(selectedTicket, 'customerTicketId')}/replies`, { method: 'POST', body: { body: ticketReply.trim() } });
      show('پاسخ تیکت ارسال شد.');
      await openTicket(Number(get(selectedTicket, 'customerTicketId')));
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'ارسال پاسخ انجام نشد.', 'error'); }
    finally { setTicketBusy(false); }
  };

  const changeTicketStatus = async (status: 'open' | 'answered' | 'closed') => {
    if (!selectedTicket || ticketBusy) return;
    if (status === 'closed' && ticketReply.trim() && !(await confirm({
      title: 'بستن تیکت',
      message: 'پاسخی که نوشته‌اید هنوز ارسال نشده است. با بستن تیکت، متن پاسخ دور ریخته می‌شود.',
      confirmLabel: 'بستن تیکت و دور ریختن پاسخ',
      danger: true,
    }))) return;
    setTicketBusy(true);
    try {
      await api(`api/admin/operations/tickets/${get(selectedTicket, 'customerTicketId')}/status`, { method: 'PATCH', body: { status } });
      show('وضعیت تیکت تغییر کرد.');
      await openTicket(Number(get(selectedTicket, 'customerTicketId')), true);
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'تغییر وضعیت انجام نشد.', 'error'); }
    finally { setTicketBusy(false); }
  };

  useEffect(() => {
    void load();
    return () => { loadSequence.current++; ticketSequence.current++; };
  }, [load]);

  const todayRevenue = metric(stats, 'todayRevenue');
  const yesterdayRevenue = metric(stats, 'yesterdayRevenue');
  const growth = todayRevenue !== null && yesterdayRevenue !== null && yesterdayRevenue > 0
    ? ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100 : null;
  const todayOrderCount = metric(stats, 'ordersToday') ?? metric(stats, 'todayOrders');
  const newUsersToday = metric(stats, 'newUsersToday');
  const roundedAverageOrder = todayRevenue !== null && todayOrderCount !== null && todayRevenue > 0 && todayOrderCount > 0
    ? Math.round(todayRevenue / todayOrderCount / 1_000_000) * 1_000_000 : null;
  const cards = [
    { label: 'فروش امروز', value: todayRevenue, currency: true, icon: CircleDollarSign, tone: 'blue',
      detail: growth === null ? 'پرداخت‌های موفق امروز' : growth.toLocaleString('fa-IR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' }) + '٪ نسبت به دیروز' },
    { label: 'فروش ماه جاری', value: metric(stats, 'monthlyRevenue'), currency: true, icon: CalendarDays, tone: 'green', detail: `از ۱ تا ${persianDay.format(new Date())} ${persianMonth.format(new Date())}` },
    { label: 'سفارش امروز', value: todayOrderCount, currency: false, icon: ShoppingCart, tone: 'violet', detail: roundedAverageOrder === null ? undefined : `میانگین ${money(roundedAverageOrder)} ریال` },
    { label: 'کل کاربران', value: metric(stats, 'totalUsers'), currency: false, icon: Users, tone: 'amber', detail: newUsersToday === null ? undefined : `${money(newUsersToday)} ثبت‌نام جدید امروز` },
  ];
  const outOfStock = metric(stats, 'outOfStockCount');
  const limitedStock = metric(stats, 'limitedStockCount');
  const stockRows = outOfStock !== null && limitedStock !== null ? [
    { label: 'قطعات ناموجود', value: outOfStock, href: '/admin/inventory', tone: 'red', icon: Package },
    { label: 'موجودی ۱ تا ۵ عدد', value: limitedStock, href: '/admin/inventory', tone: 'amber', icon: Boxes },
  ] : [{ label: 'موجودی ۰ تا ۵ عدد', value: metric(stats, 'lowStockCount'), href: '/admin/inventory', tone: 'amber', icon: Boxes }];
  const priorities = [
    { label: 'سفارش منتظر اقدام', value: metric(stats, 'ordersPending'), href: '/admin/orders', tone: 'amber', icon: Truck },
    ...stockRows,
    { label: operations.openTicketCount === null ? 'تیکت باز در موارد اخیر' : 'تیکت باز',
      value: operations.openTicketCount ?? (operationsAvailable ? operations.tickets.filter(ticket => get(ticket, 'status') === 'open').length : null),
      href: '/admin/tickets', tone: 'violet', icon: MessageSquareText },
    { label: 'رزرو جدید امروز', value: todayBookingCount, href: '/admin/repair-today', tone: 'blue', icon: CalendarDays },
  ];

  return (
    <div className={styles.dashboard}>
      <header className={styles.summaryBar}>
        <h1 className={styles.srOnly}>داشبورد مدیریتی</h1>
        <span><CalendarDays size={18} aria-hidden="true" />{dashboardDate.format(new Date())}</span>
        <button type="button" className={styles.refresh} onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" />{loading ? 'در حال دریافت…' : 'به‌روزرسانی · ' + updatedAt}
        </button>
      </header>
      {error ? <div className="error-state card"><b>داشبورد در دسترس نیست</b><span>{error}</span><button className="primary" type="button" onClick={() => void load()}>تلاش دوباره</button></div> : loading ? <DashboardSkeleton /> : <>
        {warning && <div className="dashboard-warning" role="status">{warning}</div>}
        <div className={styles.metrics}>{cards.map(({ label, value, currency, icon: Icon, detail, tone }) =>
          <article className={styles.metric} data-tone={tone} key={label}>
            <header><span>{label}</span><i><Icon size={18} aria-hidden="true" /></i></header>
            <div className={styles.value}>{money(value)}{currency && value !== null && <small> ریال</small>}</div>
            {detail && <small data-trend={label === 'فروش امروز' && growth !== null ? (growth >= 0 ? 'positive' : 'negative') : undefined}>{detail}</small>}
          </article>
        )}</div>
        <div className={styles.center}>
          <Trend data={trends} />
          <section className={styles.panel} aria-labelledby="dashboard-priorities">
            <header className={styles.panelHead}><h2 id="dashboard-priorities">نیازمند رسیدگی</h2></header>
            <div className={styles.priorities}>{priorities.map(({ label, value, href, tone, icon: Icon }) =>
              <Link href={href} key={label}><i data-tone={tone}><Icon size={17} aria-hidden="true" /></i><span>{label}</span><b data-tone={tone}>{money(value)}</b></Link>
            )}</div>
            {!!operations.tickets.length && <details className={styles.recentTickets}>
              <summary>تیکت‌های اخیر</summary>
              {operations.tickets.map(ticket => <button key={get(ticket, 'customerTicketId')} type="button" onClick={() => void openTicket(Number(get(ticket, 'customerTicketId')))}>{get(ticket, 'subject')}</button>)}
            </details>}
          </section>
        </div>
        <section className={styles.panel} aria-labelledby="dashboard-orders">
          <header className={styles.panelHead}><h2 id="dashboard-orders">سفارش‌های اخیر</h2><Link href="/admin/orders">همه سفارش‌ها <ArrowLeft size={15} aria-hidden="true" /></Link></header>
          {operations.orders.length ? <div className={styles.orderScroll}>
            <table className={styles.orderTable}>
              <thead><tr>{['شماره', 'مشتری', 'اقلام', 'مبلغ (ریال)', 'وضعیت', 'زمان', ''].map((label, index) => <th key={label || index} scope="col" aria-label={label || 'عملیات'}>{label}</th>)}</tr></thead>
              <tbody>{operations.orders.map(order => {
                const orderId = Number(get(order, 'orderId'));
                const rawItems = get(order, 'items');
                const items = Array.isArray(rawItems) ? rawItems : [];
                const shipment = get(order, 'shipment');
                const status = String(get(order, 'status') ?? '');
                const statusTitle = get(order, 'statusTitle') || statusNames[status.toLowerCase()] || status || '—';
                return <tr key={orderId}>
                  <td data-label="شماره"><Link href={'/admin/orders?orderId=' + orderId}>#{localizeDigits(get(order, 'orderNumber') || orderId)}</Link></td>
                  <td data-label="مشتری">{customerLabel(order)}</td>
                  <td data-label="اقلام"><ul className={styles.items}>{items.slice(0, 3).map(item => {
                    const imageUrl = String(get(item, 'imageUrl') || get(item, 'productImageUrl') || get(item, 'thumbnailUrl') || '');
                    const productName = String(get(item, 'productName') || 'محصول ' + get(item, 'productId'));
                    return <li key={get(item, 'orderItemId')}><AdminImage className={styles.itemImage} src={imageUrl} alt={imageUrl ? `تصویر ${productName}` : ''} /><span>{productName} × {money(get(item, 'quantity'))}</span></li>;
                  })}</ul>{items.length > 3 && <small>{money(items.length - 3)} قلم دیگر</small>}</td>
                  <td data-label="مبلغ (ریال)">{money(get(order, 'grandTotal'))}</td>
                  <td data-label="وضعیت"><span className={styles.status} data-status={status.toLowerCase()}>{statusTitle}</span></td>
                  <td data-label="زمان" className={styles.orderTime}><time dateTime={String(get(order, 'createdAt') ?? '')}>{time(get(order, 'createdAt'))}</time>
                    {shipment && operations.carriers.some(carrier => get(carrier, 'isAvailable')) && <details className={styles.carrier}>
                      <summary>دعوت پیک</summary>
                      <select aria-label={'پیک سفارش ' + orderId} disabled={invitingOrderId !== null} value={carrierSelections[orderId] ?? ''} onChange={event => setCarrierSelections(current => ({ ...current, [orderId]: event.target.value }))}>
                        <option value="">انتخاب پیک</option>
                        {operations.carriers.filter(carrier => get(carrier, 'isAvailable')).map(carrier => <option key={get(carrier, 'shippingCarrierId')} value={get(carrier, 'shippingCarrierId')}>{get(carrier, 'name')}</option>)}
                      </select>
                      <button type="button" disabled={!carrierSelections[orderId] || invitingOrderId !== null} onClick={() => void inviteCarrier(orderId)}><Truck size={15} aria-hidden="true" />ارسال دعوت</button>
                    </details>}
                  </td>
                  <td data-label="عملیات"><Link className={styles.orderDetails} href={'/admin/orders?orderId=' + orderId} aria-label={'مشاهده سفارش ' + (get(order, 'orderNumber') || orderId)}><Eye size={16} aria-hidden="true" /></Link></td>
                </tr>;
              })}</tbody>
            </table>
          </div> : <p className={styles.empty}>{operationsAvailable ? 'سفارش جدیدی وجود ندارد.' : 'دریافت سفارش‌ها انجام نشد.'}</p>}
        </section>
        {selectedTicket && <div className="drawer-layer" role="presentation" onMouseDown={() => { void closeTicket(); }}><aside ref={ticketDialogRef} tabIndex={-1} className="drawer ticket-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-ticket-title" onMouseDown={event => event.stopPropagation()}><header><div><b id="admin-ticket-title">{get(selectedTicket, 'subject')}</b><span>تیکت #{get(selectedTicket, 'customerTicketId')} · {customerLabel(selectedTicket)}</span></div><button type="button" aria-label="بستن" disabled={ticketBusy} onClick={() => { void closeTicket(); }}><X size={18} /></button></header><div className="ticket-drawer-content"><div className="ticket-toolbar"><select aria-label="وضعیت تیکت" value={get(selectedTicket, 'status')} disabled={ticketBusy} onChange={event => void changeTicketStatus(event.target.value as 'open' | 'answered' | 'closed')}><option value="open">باز</option><option value="answered">پاسخ داده‌شده</option><option value="closed">بسته</option></select></div><div className="ticket-conversation"><article data-support="false"><b>کاربر</b><time>{date(get(selectedTicket, 'createdAt'))}</time><p>{get(selectedTicket, 'message')}</p></article>{(get(selectedTicket, 'replies') || []).map((reply: any) => <article key={get(reply, 'customerTicketReplyId')} data-support={String(Boolean(get(reply, 'isFromSupport')))}><b>{get(reply, 'isFromSupport') ? 'پشتیبانی' : 'کاربر'}</b><time>{date(get(reply, 'createdAt'))}</time><p>{get(reply, 'body')}</p></article>)}</div>{get(selectedTicket, 'status') !== 'closed' && <div className="ticket-reply"><textarea rows={5} value={ticketReply} disabled={ticketBusy} onChange={event => setTicketReply(event.target.value)} placeholder="پاسخ پشتیبانی را بنویسید…"/><button className="primary" type="button" disabled={!ticketReply.trim() || ticketBusy} onClick={() => void sendTicketReply()}><Send size={16} />ارسال پاسخ</button></div>}</div></aside></div>}
      </>}
    </div>
  );
}

function DashboardSkeleton() {
  return <div className={styles.loading} aria-label="در حال دریافت اطلاعات داشبورد" aria-busy="true">
    <div className={styles.metrics}>{Array.from({ length: 4 }, (_, index) => <div className={styles.metric + ' skeleton-shimmer'} key={index} />)}</div>
    <div className={styles.center}><div className={styles.panel + ' skeleton-shimmer'} /><div className={styles.panel + ' skeleton-shimmer'} /></div>
  </div>;
}

const periods = [7, 14, 30] as const;

function Trend({ data }: { data: Json }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>(30);
  const raw = get(data, 'salesTrend');
  const points = Array.isArray(raw) ? raw.flatMap(point => {
    const day = new Date(String(get(point, 'date') ?? ''));
    const value = metric(point, 'value');
    return value !== null && Number.isFinite(day.getTime()) ? [{ day, value }] : [];
  }).sort((a, b) => a.day.getTime() - b.day.getTime()).slice(-period) : [];
  const values = points.map(point => point.value);
  const width = 720;
  const height = 170;
  const valuesAreFlat = values.length > 0 && values.every(value => value === values[0]);
  const flatRange = Math.max(Math.abs(values[0] ?? 0) * 0.1, 1);
  const max = valuesAreFlat ? (values[0] ?? 0) + flatRange : Math.max(1, ...values);
  const min = valuesAreFlat ? (values[0] ?? 0) - flatRange : Math.min(0, ...values);
  const coords = values.map((value, index) => [
    points.length === 1 ? width / 2 : 4 + index / (points.length - 1) * (width - 8),
    6 + (max - value) / (max - min) * (height - 12),
  ]);
  const line = coords.map(([x, y], index) => [index ? 'L' : 'M', x, y].join(' ')).join(' ');
  const tickCount = Math.min(points.length, period === 7 ? 3 : 5);
  const ticks = Array.from({ length: tickCount }, (_, index) => points[Math.round(index * (points.length - 1) / Math.max(1, tickCount - 1))]);
  return <section className={styles.panel + ' ' + styles.trend} aria-labelledby="dashboard-trend-title">
    <header className={styles.panelHead}>
      <h2 id="dashboard-trend-title">روند فروش</h2>
      <div className={styles.periods} role="group" aria-label="بازهٔ نمودار">
        {periods.map(days => <button type="button" key={days} aria-pressed={period === days} onClick={() => setPeriod(days)}>{money(days)} روز</button>)}
      </div>
    </header>
    {points.length ? <>
      <div className={styles.trendSummary} aria-live="polite"><b>{money(values.reduce((sum, value) => sum + value, 0))}</b> ریال <small>مجموع مبلغ سفارش‌ها</small></div>
      <svg className={styles.chart} viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none" role="img" aria-label={'نمودار مبلغ سفارش‌ها در ' + money(period) + ' روز'}>
        {[0.25, 0.5, 0.75, 1].map(fraction => <line key={fraction} x1={0} x2={width} y1={height * fraction - 1} y2={height * fraction - 1} />)}
        {coords.length > 1 ? <><path className={styles.chartFill} d={[line, 'L', coords[coords.length - 1][0], height, 'L', coords[0][0], height, 'Z'].join(' ')} /><path className={styles.chartLine} d={line} /><circle className={styles.chartEnd} cx={coords[coords.length - 1][0]} cy={coords[coords.length - 1][1]} r="5" /></> : <circle cx={coords[0][0]} cy={coords[0][1]} r="4" />}
      </svg>
      <div className={styles.chartLabels} dir="ltr">{ticks.map(point => <span key={point.day.toISOString()} dir="rtl">{chartDate.format(point.day)}</span>)}</div>
    </> : <p className={styles.empty}>{data === null ? 'دریافت روند فروش انجام نشد.' : 'هنوز داده‌ای برای نمایش روند وجود ندارد.'}</p>}
  </section>;
}
