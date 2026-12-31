"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { API_BASE, api, unwrapData, unwrapList } from "@/lib/api";
import { AdminImage } from "./AdminImage";
import styles from "./CarrierOrderTimeline.module.css";
import tabs from "./CategoryCatalog.module.css";

const read = (row: any, key: string) => {
  const actual = Object.keys(row ?? {}).find((name) => name.toLowerCase() === key.toLowerCase());
  return actual ? row[actual] : undefined;
};
const statusLabel = (status: string) => status === "AssignedToCarrier" ? "پذیرفته‌شده" : status === "CarrierRejected" ? "ردشده" : "در انتظار پاسخ";
const dateLabel = (value: unknown) => {
  const date = new Date(String(value ?? ""));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
};

const eventLabels: Record<string, string> = {
  CarrierInviteSent: "دعوت پیک",
  AssignedToCarrier: "پیک دعوت را پذیرفت",
  CarrierRejected: "پیک دعوت را رد کرد",
  ShipmentCreated: "ثبت محموله",
  Pending: "آماده ارسال",
  Shipped: "محموله ارسال شد",
  Delivered: "محموله تحویل شد",
  Cancelled: "محموله لغو شد",
  Canceled: "محموله لغو شد",
  SmsDelivered: "تحویل پیامک",
};
const carrierEvents = new Set(["CarrierInviteSent", "AssignedToCarrier", "CarrierRejected"]);

function CarrierOrderTimeline({ orderId }: { orderId: number }) {
  const [order, setOrder] = useState<Record<string, unknown> | null>(null);
  const [events, setEvents] = useState<Record<string, unknown>[]>([]);
  const [orderError, setOrderError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setLoading(true); setOrderError(""); setHistoryError("");
    void Promise.allSettled([
      api(`api/admin/orders/${orderId}`, { signal: request.signal }),
      api(`api/admin/orders/${orderId}/tracking`, { signal: request.signal }),
    ]).then(([details, history]) => {
      if (request.signal.aborted) return;
      if (details.status === "fulfilled") setOrder(unwrapData(details.value));
      else setOrderError(details.reason instanceof Error ? details.reason.message : "جزئیات سفارش دریافت نشد.");
      if (history.status === "fulfilled") setEvents(unwrapList(history.value));
      else setHistoryError(history.reason instanceof Error ? history.reason.message : "تاریخچهٔ دعوت دریافت نشد.");
      setLoading(false);
    });
    return () => request.abort();
  }, [orderId, refresh]);

  const shipment = read(order, "shipment") ?? read(order, "shipments")?.[0];
  const orderNumber = read(order, "orderNumber");
  const numberLabel = !orderNumber || /^\d+$/.test(orderNumber)
    ? Number(orderNumber || orderId).toLocaleString("fa-IR", { useGrouping: false })
    : String(orderNumber);
  const customer = [read(order, "customerFirstName"), read(order, "customerLastName")].filter(Boolean).join(" ") || "—";
  const method = read(shipment, "shippingMethodName") || read(order, "shippingMethod") || "—";
  const entries = read(order, "items");
  const products = Array.isArray(entries) ? entries : [];
  const latest = events.find(row => carrierEvents.has(String(read(row, "status"))));
  const current = String(read(latest, "status") ?? "");
  const imageUrl = (value: unknown) => {
    const path = String(value ?? "");
    return !path ? "" : /^(https?:|data:|blob:)/i.test(path)
      ? path
      : `${API_BASE}/${path.replaceAll(String.fromCharCode(92), "/").split("/").filter(Boolean).join("/")}`;
  };

  return <section className={styles.trackingCard} aria-label="خط زمانی پیگیری پیک">
    <nav className={`${tabs.localTabs} ${styles.tabs}`} aria-label="بخش‌های پیگیری">
      <Link href="/admin/carrierAssignments" aria-current="page">پیگیری پیک</Link>
      <Link href="/admin/orders">سفارش‌ها</Link>
    </nav>
    <div className={styles.panel}>
      <header className={styles.header}><h1>سفارش <bdi>{numberLabel}</bdi></h1>
        <Link className="ghost" href={`/admin/orders?orderId=${orderId}`}>بازگشت به سفارش</Link>
      </header>
      {orderError ? <p role="alert" className={styles.error}>{orderError}</p> : order && <dl className={styles.meta}>
        <div><dt>مشتری</dt><dd>{customer}</dd></div>
        <div><dt>روش ارسال</dt><dd>{method}</dd></div>
        <div className={styles.productMeta}><dt className={styles.visuallyHidden}>اقلام سفارش</dt><dd>{products.length ? <ul className={styles.products}>{products.map((item, index) => {
          const name = String(read(item, "productName") || "قطعه");
          const image = imageUrl(read(item, "imageUrl"));
          return <li key={read(item, "orderItemId") ?? index}>
            {image && <AdminImage className={styles.productImage} src={image} alt={`تصویر ${name}`} />}
            <span>{name}{read(item, "quantity") != null && ` × ${Number(read(item, "quantity")).toLocaleString("fa-IR")}`}</span>
          </li>;
        })}</ul> : "—"}</dd></div>
      </dl>}
      <div className={styles.sectionHeader}><h2>تاریخچه دعوت</h2>{current && <span className={current === "AssignedToCarrier" ? styles.accepted :
        current === "CarrierRejected" ? styles.rejected : styles.pending}>{statusLabel(current)}</span>}</div>
      {loading && <p role="status">در حال دریافت تاریخچه…</p>}
      {historyError ? <p role="alert" className={styles.error}>{historyError}</p>
        : events.length ? <ol className={styles.timeline}>{events.map((row, index) => {
          const status = String(read(row, "status") ?? "");
          const date = read(row, "eventTime");
          const description = read(row, "description");
          return <li className={styles.event} key={read(row, "shipmentTrackingId") ?? index}>
            <span className={styles.marker} aria-hidden="true" />
            <div><b>{eventLabels[status] ?? (status || "رویداد رهگیری")}</b>{description && <p>{description}</p>}</div>
            <time dateTime={date}>{dateLabel(date)}</time>
          </li>;
        })}</ol> : !loading && <p>برای این سفارش رویدادی ثبت نشده است.</p>}
      <div className={styles.actions}><button type="button" className="ghost" disabled={loading} onClick={() => setRefresh(value => value + 1)}>به‌روزرسانی</button></div>
    </div>
  </section>;
}

export function CarrierAssignmentsWorkspace() {
  const requestedId = Number(useSearchParams().get("orderId"));
  const orderId = Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : undefined;
  return orderId ? <CarrierOrderTimeline key={orderId} orderId={orderId} /> : <CarrierAssignmentsList />;
}

function CarrierAssignmentsList() {
  const [rows, setRows] = useState<any[]>([]);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const requestSequence = useRef(0);
  const pageSize = 50;

  const load = useCallback(async (targetPage: number) => {
    const request = ++requestSequence.current;
    setLoading(true);
    setLoadError("");
    try {
      const response = await api("api/admin/operations/carrier-assignments", { query: { status, page: targetPage, pageSize } });
      if (request !== requestSequence.current) return;
      const data = unwrapData(response);
      setRows(unwrapList(response));
      setTotal(Number(read(data, "totalCount") ?? 0));
      setPage(targetPage);
    } catch (cause) {
      if (request === requestSequence.current) setLoadError(cause instanceof Error ? cause.message : "دریافت نتیجهٔ دعوت پیک‌ها ناموفق بود.");
    } finally { if (request === requestSequence.current) setLoading(false); }
  }, [status]);
  useEffect(() => { void load(1); return () => { requestSequence.current++; }; }, [load]);

  return <>
    <div className="page-head"><div><div className="eyebrow">ارسال و پیگیری</div><h1>نتیجهٔ دعوت پیک‌ها</h1><p>وضعیت پیامک دعوت، پذیرش یا رد پیک و محصولات سفارش را بررسی کنید.</p></div><button type="button" className="ghost" disabled={loading} onClick={() => void load(page)}>↻ بروزرسانی</button></div>
    <div className="toolbar"><select className="select-filter" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">همهٔ نتیجه‌ها</option><option value="CarrierInviteSent">در انتظار پاسخ</option><option value="AssignedToCarrier">پذیرفته‌شده</option><option value="CarrierRejected">ردشده</option></select><span className="badge info">{total.toLocaleString("fa-IR")} رویداد</span></div>
    <section className="card table-card">{loadError ? <div className="error-state" role="alert"><b>دریافت نتیجه‌ها ناموفق بود</b><span>{loadError}</span><button type="button" className="ghost" onClick={() => void load(page)}>تلاش دوباره</button></div> : <div className="table-wrap"><table><thead><tr><th>نتیجه و زمان</th><th>مشتری</th><th>محصول‌های سفارش</th><th>پیک</th><th>اقدام</th></tr></thead><tbody>{!loading && rows.map((row, index) => {
      const statusValue = String(read(row, "status") ?? "");
      const products = read(row, "products") ?? [];
      const carrierName = read(row, "carrierName");
      const carrierPhone = read(row, "carrierPhoneNumber");
      return <tr key={read(row, "shipmentTrackingId") ?? index}>
        <td><span className={`badge ${statusValue === "AssignedToCarrier" ? "success" : statusValue === "CarrierRejected" ? "danger" : "info"}`}>{statusLabel(statusValue)}</span><small className="carrier-event-date">{dateLabel(read(row, "eventTime"))}</small></td>
        <td><b>{`${read(row, "customerFirstName") ?? ""} ${read(row, "customerLastName") ?? ""}`.trim() || "مشتری"}</b><small className="customer-phone" dir="ltr">{read(row, "customerPhoneNumber") ?? "—"}</small></td>
        <td>{Array.isArray(products) && products.length ? products.map((product: any, productIndex: number) => <small className="carrier-product" key={`${read(product, "productName")}-${productIndex}`}>{read(product, "productName")} × {Number(read(product, "quantity") ?? 0).toLocaleString("fa-IR")}</small>) : "—"}</td>
        <td><b>{carrierName || read(row, "description") || "—"}</b>{carrierPhone && <small className="customer-phone" dir="ltr">{carrierPhone}</small>}</td>
        <td><Link className="table-button" href={`/admin/carrierAssignments?orderId=${Number(read(row, "orderId") ?? 0)}`}>مشاهده پیگیری</Link></td>
      </tr>;
    })}</tbody></table>{loading ? <div className="loading"><i/><span>در حال دریافت نتیجه‌ها…</span></div> : !rows.length ? <div className="empty">نتیجه‌ای برای این فیلتر ثبت نشده است.</div> : null}</div>}</section>
    {Math.ceil(total / pageSize) > 1 && <div className="pagination"><button type="button" disabled={page <= 1 || loading} onClick={() => void load(page - 1)}>قبلی</button><span>صفحهٔ {page.toLocaleString("fa-IR")} از {Math.ceil(total / pageSize).toLocaleString("fa-IR")}</span><button type="button" disabled={page >= Math.ceil(total / pageSize) || loading} onClick={() => void load(page + 1)}>بعدی</button></div>}
  </>;
}
