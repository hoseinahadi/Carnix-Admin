"use client";
import {useEffect,useRef,useState} from 'react';
import {api,API_BASE,unwrapData,unwrapList} from '@/lib/api';
import {AdminImage} from './AdminImage';
import {useToast} from './Toast';
import {useConfirm} from './ConfirmProvider';
import {useDialogFocus} from '@/hooks/useDialogFocus';
import { ArrowDownUp, Search, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import styles from './OrdersCatalog.module.css';

function get(o:any,k:string){if(!o)return undefined;if(o[k]!==undefined)return o[k];const x=Object.keys(o).find(a=>a.toLowerCase()===k.toLowerCase());return x?o[x]:undefined}
const statusGroups = [
  ['', 'همه سفارش‌ها'], ['action', 'منتظر اقدام'], ['shipping', 'در ارسال'],
  ['delivered', 'تحویل‌شده'], ['cancelled', 'لغوشده'],
] as const;
const orderSortOptions = [['date-desc', 'جدیدترین سفارش'], ['date-asc', 'قدیمی‌ترین سفارش'], ['amount-desc', 'بیشترین مبلغ'], ['amount-asc', 'کمترین مبلغ']] as const;
function formatDate(value: unknown) {
 const date = new Date(String(value ?? ''));
 return Number.isNaN(+date) || date.getFullYear() < 1900 ? '—' : date.toLocaleString('fa-IR', {dateStyle:'short',timeStyle:'short'});
}
const formatOrderMoney = (value: unknown) => value == null || !Number.isFinite(Number(value)) ? '—' : `${Number(value).toLocaleString('fa-IR')} ریال`;


const orderStatusText = (value: any) => ({Pending:'در انتظار',Confirmed:'تأییدشده',Processing:'در حال آماده‌سازی',Shipped:'ارسال‌شده',Delivered:'تحویل‌شده',Cancelled:'لغوشده',Canceled:'لغوشده',Paid:'پرداخت‌شده',Unpaid:'پرداخت‌نشده'} as Record<string,string>)[String(value)] || String(value || 'ثبت نشده');
function OrderInformation({ order }: { order: any }) {
 const address = get(order,'address') || {};
 const rawItems = get(order,'items');
 const items = Array.isArray(rawItems) ? rawItems : [];
 const shipment = get(order,'shipment') || get(order,'shipments')?.[0] || {};
 const firstName = get(order,'customerFirstName') || get(address,'recipientName') || '';
 const lastName = get(order,'customerLastName') || '';
 const customer = `${firstName} ${lastName}`.trim() || 'مشتری';
 const phone = get(order,'customerPhoneNumber') || get(address,'phoneNumber') || '—';
 const money = (key: string) => { const value = get(order,key); return value == null ? 'ثبت نشده' : formatOrderMoney(value); };
 const imageUrl = (value: unknown) => { const path = String(value ?? ''); return !path ? '' : /^(https?:|data:|blob:)/i.test(path) ? path : `${API_BASE}/${path.replaceAll(String.fromCharCode(92), "/").split("/").filter(Boolean).join("/")}`; };
 return <div className="order-information"><section className="order-summary-panel"><h3>خلاصه سفارش</h3><dl><div><dt>مشتری</dt><dd>{customer}</dd></div><div><dt>تلفن مشتری</dt><dd dir="ltr">{phone}</dd></div><div><dt>وضعیت</dt><dd>{orderStatusText(get(order,'statusName') || get(order,'status'))}</dd></div><div><dt>تاریخ ثبت</dt><dd>{formatDate(get(order,'createdAt'))}</dd></div><div><dt>مبلغ نهایی</dt><dd>{money('grandTotal')}</dd></div></dl></section><section className="order-address-panel"><h3>گیرنده و نشانی</h3><b>{get(address,'recipientName') || customer}</b><p>{[get(address,'province'),get(address,'city'),get(address,'fullAddress') || get(shipment,'destinationAddress')].filter(Boolean).join('، ') || 'نشانی ثبت نشده'}</p><div><span>تلفن: {get(address,'phoneNumber') || phone}</span><span>کد پستی: {get(address,'postalCode') || '—'}</span></div></section><section className="order-items-panel"><h3>اقلام سفارش <small>{items.length.toLocaleString('fa-IR')} قلم</small></h3>{items.length ? items.map((item:any,index:number)=>{const productName=get(item,'productName') || `محصول ${get(item,'productId')}`;const photo=imageUrl(get(item,'imageUrl'));return <article key={get(item,'orderItemId')??`${get(item,'productId')}-${index}`}>{photo && <AdminImage className="order-item-image" src={photo} alt={`تصویر ${productName}`} /> }<div><b>{productName}</b><small>شناسه محصول: {get(item,'productId')}</small></div><span>{Number(get(item,'quantity') || 0).toLocaleString('fa-IR')} عدد</span><strong>{formatOrderMoney(get(item,'unitPrice'))}</strong></article>}) : <p>اقلامی از سرور دریافت نشده است.</p>}</section><section className="order-total-panel"><h3>جزئیات مبلغ</h3><dl>{[['subtotal','جمع کالاها'],['discountTotal','تخفیف'],['taxTotal','مالیات'],['grandTotal','مبلغ نهایی']].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{money(key)}</dd></div>)}</dl></section></div>;
}

export function OrdersManager(){
 const {confirm}=useConfirm();
 const {show}=useToast();
 const [rows,setRows]=useState<any[]>([]),[loading,setLoading]=useState(true),[status,setStatus]=useState(''),[search,setSearch]=useState(''),[selected,setSelected]=useState<any>(null),[statuses,setStatuses]=useState<any[]>([]),[statusId,setStatusId]=useState(''),[carrierId,setCarrierId]=useState('0'),[carriers,setCarriers]=useState<any[]>([]),[reason,setReason]=useState(''),[page,setPage]=useState(1),[totalCount,setTotalCount]=useState(0),[busy,setBusy]=useState(false),[tracking,setTracking]=useState<any[]>([]),[inviteBusy,setInviteBusy]=useState(false),[sort,setSort]=useState<(typeof orderSortOptions)[number][0]>('date-desc'),[shipmentFilter,setShipmentFilter]=useState<'all'|'yes'|'no'>('all');
 const [trackingState,setTrackingState]=useState<'loading'|'ready'|'error'>('loading');
 const detailRequest=useRef(0);
 const listRequest=useRef(0);
 const draftBaseline=useRef({statusId:'',carrierId:'0'});
 const lastRequestedPage=useRef(1);
 const appliedSearch=useRef('');
 const [listError,setListError]=useState('');
 const closeDetails=async(force=false)=>{const dirty=reason.trim()||statusId!==draftBaseline.current.statusId||carrierId!==draftBaseline.current.carrierId;if(!force&&dirty&&!await confirm({title:'بستن جزئیات سفارش',message:'تغییر وضعیت، انتخاب پیک یا دلیل لغو هنوز ثبت نشده است. با بستن پنجره این تغییرها از دست می‌روند.',confirmLabel:'بستن و دور ریختن تغییرها',danger:true}))return;detailRequest.current++;setSelected(null);setReason('');};
 const orderDialogRef=useDialogFocus<HTMLElement>(Boolean(selected),()=>{void closeDetails()});
 const pageSize=30;
 const load=async(targetPage=page,filterOverride?:{status?:string;search?:string;sort?:typeof sort;shipment?:typeof shipmentFilter})=>{lastRequestedPage.current=targetPage;const request=++listRequest.current;setLoading(true);setListError('');const selectedSort=filterOverride?.sort??sort;const [sortBy,sortDirection]=selectedSort.split('-');const selectedShipment=filterOverride?.shipment??shipmentFilter;try{const response=await api('api/admin/orders',{query:{page:targetPage,pageSize,statusGroup:filterOverride?.status??status,search:filterOverride?.search??appliedSearch.current,sortBy,sortDirection,hasShipment:selectedShipment==='all'?undefined:selectedShipment==='yes'}});if(request!==listRequest.current)return;const paged=get(response,'mainResults')??unwrapData(response);setRows(unwrapList(response));setTotalCount(Number(get(paged,'totalCount')||0));setPage(targetPage)}catch(e:any){if(request===listRequest.current)setListError(e?.message||'دریافت سفارش‌ها انجام نشد.')}finally{if(request===listRequest.current)setLoading(false)}};
 const loadReferences=async()=>{const [statusResult,overviewResult]=await Promise.allSettled([api('api/OrderStatus'),api('api/admin/operations/overview',{query:{orderCount:1,ticketCount:1}})]);if(statusResult.status==='fulfilled')setStatuses(unwrapList(statusResult.value));else show('دریافت وضعیت‌های سفارش انجام نشد.','error');if(overviewResult.status==='fulfilled'){const result=get(unwrapData(overviewResult.value),'carriers');setCarriers(Array.isArray(result)?result:[])}else show('فهرست پیک‌ها دریافت نشد؛ مدیریت سایر بخش‌های سفارش همچنان فعال است.','error')};
 useEffect(()=>{void load(1);void loadReferences();return()=>{listRequest.current++;detailRequest.current++;}},[]);
 useEffect(()=>{
   const nextSearch=search.trim();
   if(nextSearch===appliedSearch.current)return;
   const timer=setTimeout(()=>{appliedSearch.current=nextSearch;void load(1,{search:nextSearch})},350);
   return()=>clearTimeout(timer);
 },[search,status,sort,shipmentFilter]);
 const detail=async(id:any)=>{const request=++detailRequest.current;try{const order=unwrapData(await api(`api/admin/orders/${id}`));if(request!==detailRequest.current)return;setTracking([]);setTrackingState('loading');setSelected(order);const currentStatus=get(order,'orderStatusId')??get(order,'statusId')??statuses.find(s=>String(get(s,'code')??get(s,'title')??'').toLowerCase()===String(get(order,'status')??'').toLowerCase())?.orderStatusId;const shipment=get(order,'shipment')??get(order,'shipments')?.[0];const nextStatusId=currentStatus?String(currentStatus):'';const nextCarrierId=String(get(shipment,'shippingCarrierId')??0);draftBaseline.current={statusId:nextStatusId,carrierId:nextCarrierId};setStatusId(nextStatusId);setCarrierId(nextCarrierId);setReason('');}catch(e:any){if(request===detailRequest.current)show(e.message,'error')}};
 useEffect(()=>{const requestedOrderId=Number(new URLSearchParams(window.location.search).get('orderId'));if(Number.isInteger(requestedOrderId)&&requestedOrderId>0)void detail(requestedOrderId)},[]);
 const change=async()=>{if(!selected||!statusId||busy)return;setBusy(true);try{await api(`api/admin/orders/${get(selected,'orderId')}/status`,{method:'PATCH',body:{statusId:+statusId,carrierId:+carrierId||0}});show('وضعیت سفارش تغییر کرد.');await load(page);await detail(get(selected,'orderId'))}catch(e:any){show(e.message,'error')}finally{setBusy(false)}};
 const cancel=async()=>{if(!selected||!reason.trim()||busy)return;if(!await confirm({title:'لغو سفارش',message:`سفارش مشتری ${get(selected,'customerFirstName')??''} لغو شود؟ این عملیات روی روند سفارش اثر می‌گذارد.`,confirmLabel:'لغو سفارش',danger:true}))return;setBusy(true);try{await api(`api/admin/orders/${get(selected,'orderId')}/cancel`,{method:'POST',body:{reason:reason.trim()}});show('سفارش لغو شد.');setReason('');await load(page);await closeDetails(true)}catch(e:any){show(e.message,'error')}finally{setBusy(false)}};
 const invite=async()=>{if(!selected||!carrierId||carrierId==='0'||inviteBusy)return;setInviteBusy(true);try{const result=await api(`api/admin/operations/orders/${get(selected,'orderId')}/invite-carrier`,{method:'POST',body:{carrierId:Number(carrierId)}});show(get(result,'message')||'دعوت‌نامه برای پیک پیامک شد.');await detail(get(selected,'orderId'))}catch(e:any){show(e.message,'error')}finally{setInviteBusy(false)}};
 useEffect(()=>{
   if(!selected)return;
   const controller=new AbortController();
   const id=get(selected,'orderId');
   let timer: ReturnType<typeof setTimeout>;
   const poll=async()=>{
     try{
       const result=await api(`api/admin/orders/${id}/tracking`,{signal:controller.signal});
       if(!controller.signal.aborted){setTracking(unwrapList(result));setTrackingState('ready');}
     }catch{
       if(!controller.signal.aborted){setTracking([]);setTrackingState('error');}
     }finally{
       if(!controller.signal.aborted)timer=setTimeout(poll,5000);
     }
   };
   void poll();
   return()=>{controller.abort();clearTimeout(timer);};
 },[selected]);
 const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
 const lastRow = (page - 1) * pageSize + rows.length;
 return <>
   <h1 className={styles.srOnly}>سفارش‌ها</h1>
   <section className={'card ' + styles.surface} aria-label="فهرست سفارش‌ها">
     <div className={styles.views} role="group" aria-label="وضعیت سفارش‌ها">
       {statusGroups.map(([value, title]) => <button key={value} type="button" aria-pressed={status === value}
         onClick={() => { setStatus(value); void load(1, { status: value, search: appliedSearch.current }); }}>{title}</button>)}
     </div>
     <form className={styles.search} onSubmit={event => {
       event.preventDefault(); appliedSearch.current = search.trim();
       void load(1);
     }}>
       <label><Search size={17} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)}
         placeholder="شماره سفارش، نام یا تلفن" aria-label="شماره سفارش، نام یا تلفن" /></label>
       {(search || appliedSearch.current) && <button className="ghost" type="button" onClick={() => {
         setSearch(''); appliedSearch.current = ''; void load(1);
       }}>پاک‌کردن</button>}
       <details className={styles.controlMenu}><summary aria-label="مرتب‌سازی سفارش‌ها" title="مرتب‌سازی"><ArrowDownUp size={17}/></summary><div role="group" aria-label="ترتیب نمایش سفارش‌ها">{orderSortOptions.map(([value,label])=><button type="button" key={value} aria-pressed={sort===value} onClick={event=>{setSort(value);void load(1,{sort:value});event.currentTarget.closest('details')?.removeAttribute('open')}}>{label}</button>)}</div></details>
       <details className={styles.controlMenu}><summary aria-label="فیلتر سفارش‌ها" title="فیلترها"><SlidersHorizontal size={17}/>{shipmentFilter!=='all'&&<i/>}</summary><div role="group" aria-label="فیلتر وضعیت محموله">{([['all','همه سفارش‌ها'],['yes','دارای محموله'],['no','بدون محموله']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={shipmentFilter===value} onClick={event=>{setShipmentFilter(value);void load(1,{shipment:value});event.currentTarget.closest('details')?.removeAttribute('open')}}>{label}</button>)}</div></details>
     </form>
     {loading ? <div className="loading" role="status"><i/><span>در حال دریافت سفارش‌ها…</span></div> : listError ?
       <div className="error-state" role="alert"><b>دریافت سفارش‌ها ناموفق بود</b><span>{listError}</span>
         <button type="button" className="ghost" onClick={() => void load(lastRequestedPage.current)}>تلاش دوباره</button></div>
       : !rows.length ? <div className="empty">سفارشی با این فیلتر پیدا نشد.</div>
       : <>
         <table className={styles.table} aria-label="سفارش‌ها">
           <thead><tr><th scope="col">سفارش</th><th scope="col">مشتری</th><th scope="col">مبلغ (ریال)</th><th scope="col">وضعیت</th><th scope="col">پیک</th></tr></thead>
           <tbody>{rows.map(row => {
             const id = Number(get(row, 'orderId'));
             const ref = String(get(row, 'orderNumber') || id);
             const display = /^\d+$/.test(ref) ? '#' + Number(ref).toLocaleString('fa-IR', { useGrouping: false }) : ref;
             const customer = [get(row, 'customerFirstName'), get(row, 'customerLastName')].filter(Boolean).join(' ') || 'مشتری';
             const carrierStatus = String(get(row, 'latestCarrierStatus') ?? '');
             const rawStatus = String(get(row, 'status') ?? '');
             const canInviteCarrier = !get(row, 'hasShipment') && !carrierStatus && ['Confirmed', 'Processing', 'Ready', 'ReadyToShip'].includes(rawStatus);
             const carrierLabel = carrierStatus === 'AssignedToCarrier' ? 'پذیرفته شد' : carrierStatus === 'CarrierRejected' ? 'رد شد'
               : carrierStatus === 'CarrierInviteSent' ? 'دعوت پیک' : get(row, 'hasShipment') ? 'محموله ثبت شده' : 'فاقد محموله';
             const amount = get(row, 'grandTotal') ?? get(row, 'totalAmount');
             return <tr key={id}>
               <td><small className={styles.compactLabel}>سفارش</small><button className={styles.number} type="button" aria-label={'مشاهده سفارش ' + display} onClick={() => void detail(id)}><bdi>{display}</bdi></button></td>
               <td><small className={styles.compactLabel}>مشتری</small><b>{customer}</b><small className="customer-phone" dir="ltr">{get(row, 'customerPhoneNumber') ?? '—'}</small></td>
               <td><small className={styles.compactLabel}>مبلغ (ریال)</small>{amount == null ? '—' : Number(amount).toLocaleString('fa-IR')}</td>
               <td><small className={styles.compactLabel}>وضعیت</small><span className="badge info">{orderStatusText(get(row, 'statusName') ?? get(row, 'status'))}</span></td>
               <td><small className={styles.compactLabel}>پیک</small>{canInviteCarrier
                 ? <button className={styles.inviteCarrier} type="button" onClick={() => void detail(id)} aria-label={`دعوت پیک برای سفارش ${display}`}>دعوت پیک</button>
                 : <span>{carrierLabel}</span>}</td>
             </tr>;
           })}</tbody>
         </table>
         <div className={styles.footer} aria-live="polite">{((page - 1) * pageSize + 1).toLocaleString('fa-IR')} تا {lastRow.toLocaleString('fa-IR')} از {totalCount.toLocaleString('fa-IR')} سفارش</div>
         {totalPages > 1 && <nav className={styles.pagination} aria-label="صفحه‌بندی سفارش‌ها">
           <button className="ghost" type="button" disabled={page <= 1} onClick={() => void load(page - 1)}>قبلی</button>
           <span>{page.toLocaleString('fa-IR')} از {totalPages.toLocaleString('fa-IR')}</span>
           <button className="ghost" type="button" disabled={page >= totalPages} onClick={() => void load(page + 1)}>بعدی</button>
         </nav>}
       </>}
   </section>
   {selected&&<div className="drawer-layer" role="presentation" onMouseDown={()=>{if(!busy)void closeDetails()}}><aside ref={orderDialogRef} tabIndex={-1} className="drawer order-drawer" role="dialog" aria-modal="true" aria-labelledby="order-drawer-title" onMouseDown={e=>e.stopPropagation()}><header><div><b id="order-drawer-title">{get(selected,'customerFirstName')||'مشتری'} {get(selected,'customerLastName')||''}</b><span dir="ltr">{get(selected,'customerPhoneNumber')||'—'} · مدیریت سفارش</span></div><button type="button" aria-label="بستن جزئیات سفارش" disabled={busy} onClick={()=>{void closeDetails()}}>×</button></header><div className="drawer-content"><OrderInformation order={selected}/><div className="order-actions"><h4>تغییر وضعیت سفارش</h4><select aria-label="وضعیت جدید سفارش" value={statusId} disabled={busy} onChange={e=>setStatusId(e.target.value)}><option value="">انتخاب وضعیت</option>{statuses.map((s,i)=><option key={get(s,'orderStatusId')??i} value={get(s,'orderStatusId')}>{get(s,'title')??get(s,'code')}</option>)}</select><button className="primary" disabled={!statusId||busy} onClick={()=>void change()}>ثبت وضعیت</button></div><div className="order-actions"><h4>دعوت پیک و نتیجهٔ پاسخ</h4><Link className="ghost" href={`/admin/carrierAssignments?orderId=${get(selected,'orderId')}`}>پیگیری پیک</Link><label><span>پیک (نام و تلفن)</span><select aria-label="انتخاب پیک برای دعوت" value={carrierId} disabled={inviteBusy} onChange={e=>setCarrierId(e.target.value)}><option value="0">انتخاب پیک</option>{carriers.map((carrier,i)=><option key={get(carrier,'shippingCarrierId')??i} disabled={!get(carrier,'isAvailable')} value={get(carrier,'shippingCarrierId')}>{get(carrier,'name')} · {get(carrier,'customerSupportPhone')||'بدون تلفن'}{!get(carrier,'isAvailable')?' (غیرفعال)':''}</option>)}</select></label><button type="button" className="primary" disabled={carrierId==='0'||inviteBusy} onClick={()=>void invite()}>{inviteBusy?'در حال ارسال…':'ارسال دعوت‌نامهٔ پیامکی'}</button>{trackingState === 'error' && <p role="alert">دریافت رهگیری ناموفق بود. دوباره تلاش می‌شود.</p>}{trackingState === 'loading' && <p role="status">در حال دریافت رهگیری…</p>}{trackingState === 'ready' && tracking.length>0&&<div className="carrier-results"><b>نتیجه‌های پیک</b>{tracking.filter(item=>['CarrierInviteSent','CarrierRejected','AssignedToCarrier'].includes(String(get(item,'status')))).map((item:any,index:number)=><p key={get(item,'shipmentTrackingId')??index}><strong>{get(item,'status')==='CarrierRejected'?'رد کرد':get(item,'status')==='AssignedToCarrier'?'پذیرفت':'دعوت ارسال شد'}</strong> · {get(item,'description')} <small>{formatDate(get(item,'eventTime'))}</small></p>)}</div>}</div><div className="order-actions danger-zone"><h4>لغو سفارش</h4><textarea aria-label="دلیل لغو سفارش" rows={3} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="دلیل لغو"/><button disabled={!reason.trim()||busy} onClick={()=>void cancel()}>لغو سفارش</button></div></div></aside></div>}</>
}
