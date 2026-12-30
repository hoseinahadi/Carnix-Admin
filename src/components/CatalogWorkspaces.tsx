'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, ChevronLeft, ChevronDown, FolderTree, PackagePlus, Search, Sparkles, Tag } from 'lucide-react';
import { API_BASE, api, unwrapData, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import styles from './CatalogWorkspaces.module.css';

type Row = Record<string, any>;
type Category = { id:number; name:string; parentId:number|null; children:Category[]; raw:Row };
const get=(o:Row|undefined,k:string)=>{if(!o)return undefined;const hit=Object.keys(o).find(x=>x.toLowerCase()===k.toLowerCase());return hit?o[hit]:undefined};
const brandImage=(value:unknown)=>{const path=String(value??'').trim();return path?(path.startsWith('/')?`${API_BASE}${path}`:path):''};
const productId=(p:Row)=>Number(get(p,'productId')??get(p,'id'));
const productName=(p:Row)=>String(get(p,'productName')??get(p,'name')??`محصول ${productId(p)}`);
const totalPages=(response:unknown,pageSize:number)=>{const data=unwrapData(response) as Row;const explicit=Number(get(data,'totalPages'));if(explicit>0)return explicit;const total=Number(get(data,'totalCount'));return total>0?Math.ceil(total/pageSize):1};
function toTree(items:any[]):Category[]{
 const flat:Category[]=[]; const walk=(nodes:any[],parentId:number|null)=>nodes.forEach(raw=>{const id=Number(get(raw,'categoryId')??get(raw,'id'));if(!id)return;const item={id,name:String(get(raw,'name')??get(raw,'title')??`دسته ${id}`),parentId:Number(get(raw,'parentCategoryId'))||parentId,children:[],raw};flat.push(item);const kids=get(raw,'subCategories')??get(raw,'children');if(Array.isArray(kids))walk(kids,id)});walk(items,null);
 const map=new Map(flat.map(x=>[x.id,x]));flat.forEach(x=>{if(x.parentId&&map.has(x.parentId))map.get(x.parentId)!.children.push(x)});return flat.filter(x=>!x.parentId||!map.has(x.parentId));
}
const descendants=(c:Category):Category[]=>[c,...c.children.flatMap(descendants)];
async function loadCategoryProducts(categoryId:number):Promise<Row[]>{
 const pageSize=50;
 const first=await api(`api/Product/category/${categoryId}`,{query:{page:1,pageSize}});
 const pages=totalPages(first,pageSize);
 const rest=await Promise.all(Array.from({length:Math.max(0,pages-1)},(_,index)=>api(`api/Product/category/${categoryId}`,{query:{page:index+2,pageSize}})));
 return [first,...rest].flatMap(unwrapList);
}
function Picker({rows,selected,setSelected,placeholder}:{rows:Row[];selected:Set<number>;setSelected:(v:Set<number>)=>void;placeholder:string}){const[q,setQ]=useState('');const visible=rows.filter(x=>productName(x).toLowerCase().includes(q.toLowerCase())||String(get(x,'productCode')??'').toLowerCase().includes(q.toLowerCase()));return <div className="entity-picker"><div className="entity-search"><Search size={16}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={placeholder}/><span>{selected.size.toLocaleString('fa-IR')} انتخاب</span></div><div className="entity-grid">{visible.map(row=>{const id=productId(row);return <button type="button" className={selected.has(id)?'selected':''} onClick={()=>{const n=new Set(selected);n.has(id)?n.delete(id):n.add(id);setSelected(n)}} key={id}><span className="entity-check">{selected.has(id)?'✓':''}</span><div><b>{productName(row)}</b><small>{get(row,'productCode')??'بدون کد'} · {get(row,'categoryName')??'بدون دسته'}</small></div></button>})}</div></div>}
function TreeNode({node,active,onPick}:{node:Category;active:number|null;onPick:(c:Category)=>void}){const[open,setOpen]=useState(false);return <div className="tree-node"><div className={active===node.id?'tree-row active':'tree-row'}><button className="tree-expand" disabled={!node.children.length} onClick={()=>setOpen(!open)}>{node.children.length?(open?<ChevronDown/>:<ChevronLeft/>):<span/>}</button><button className="tree-label" onClick={()=>onPick(node)}><FolderTree size={17}/><span><b>{node.name}</b><small>{node.children.length?`${node.children.length.toLocaleString('fa-IR')} زیر‌دسته`:'بدون زیر‌دسته'}</small></span></button></div>{open&&node.children.length>0&&<div className="tree-children">{node.children.map(x=><TreeNode node={x} active={active} onPick={onPick} key={x.id}/>)}</div>}</div>}

export function CategoriesWorkspace(){
  const [tree,setTree]=useState<Category[]>([]),[active,setActive]=useState<Category|null>(null),[products,setProducts]=useState<Row[]>([]),[query,setQuery]=useState(''),[page,setPage]=useState(1),[loadingProducts,setLoadingProducts]=useState(false),[productsError,setProductsError]=useState('');
  const [treeLoading,setTreeLoading]=useState(true),[treeError,setTreeError]=useState('');
  const treeRequest=useRef(0),pickRequest=useRef(0);
  const loadTree=useCallback(async()=>{
    const request=++treeRequest.current;setTreeLoading(true);setTreeError('');
    try { const response=await api('api/Category/menu');if(request===treeRequest.current)setTree(toTree(unwrapList(response))); }
    catch(cause) { if(request===treeRequest.current)setTreeError(cause instanceof Error?cause.message:'دریافت دسته‌بندی‌ها ناموفق بود.'); }
    finally { if(request===treeRequest.current)setTreeLoading(false); }
  },[]);
  useEffect(()=>{void loadTree();return()=>{treeRequest.current++;pickRequest.current++;};},[loadTree]);
  const pick=async(c:Category)=>{const request=++pickRequest.current;setActive(c);setProducts([]);setProductsError('');setLoadingProducts(true);setPage(1);const ids=[c,...c.children.flatMap(descendants)];const rs=await Promise.allSettled(ids.map(x=>loadCategoryProducts(x.id)));if(request!==pickRequest.current)return;const failed=rs.filter(x=>x.status==='rejected').length;const unique=new Map<number,Row>();rs.forEach(result=>{if(result.status==='fulfilled')for(const product of result.value){const id=productId(product);if(id>0&&!unique.has(id))unique.set(id,product)}});setProducts([...unique.values()]);if(failed)setProductsError(`دریافت محصولات ${failed} دسته از ${ids.length} دسته ناموفق بود.`);setLoadingProducts(false)};
  const filtered=products.filter(p=>`${productName(p)} ${get(p,'productCode')??''}`.toLowerCase().includes(query.toLowerCase()));const shown=filtered.slice((page-1)*20,page*20);
  return <div className={styles.categoryWorkspace}><div className="page-head"><h1>ساختار دسته‌بندی</h1></div><div className="catalog-workspace"><aside className="card category-tree" aria-label="درخت دسته‌بندی">
    {treeLoading?<div className="loading" role="status"><i/><span>در حال دریافت دسته‌ها…</span></div>:treeError?<div className="category-load-error" role="alert"><span>{treeError}</span><button type="button" className="ghost" onClick={()=>void loadTree()}>تلاش دوباره</button></div>:tree.length?tree.map(x=><TreeNode node={x} active={active?.id??null} onPick={pick} key={x.id}/>):<div className="empty small">دسته‌بندی‌ای برای نمایش پیدا نشد.</div>}
  </aside><main className="card category-stage">{active&&<><h2>{active.name}</h2><div className="product-browser-toolbar"><div className="product-browser-search"><Search size={17}/><input value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="جست‌وجوی محصول..."/></div><span>{filtered.length} محصول</span></div>{loadingProducts?<div className="loading" role="status"><i/><span>در حال دریافت محصولات دسته…</span></div>:productsError?<div className="category-load-error" role="alert"><span>{productsError}</span><button type="button" className="ghost" onClick={()=>void pick(active)}>تلاش دوباره</button></div>:<div className="product-cards">{shown.map(p=><article key={productId(p)}><Boxes/><b>{productName(p)}</b></article>)}</div>}{!loadingProducts&&!productsError&&!shown.length&&<div className="empty small">محصولی در این دسته پیدا نشد.</div>}{Math.ceil(filtered.length/20)>1&&<div className="product-pagination"><button className="ghost" disabled={page===1} onClick={()=>setPage(page-1)}>قبلی</button><span>{page} از {Math.ceil(filtered.length/20)}</span><button className="ghost" disabled={page>=Math.ceil(filtered.length/20)} onClick={()=>setPage(page+1)}>بعدی</button></div>}</>}</main></div></div>
}
export function BundlesWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [bundles, setBundles] = useState<Row[]>([]);
  const [active, setActive] = useState<Row | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [selectedProducts, setSelectedProducts] = useState<Map<number, Row>>(new Map());
  const [results, setResults] = useState<Row[]>([]);
  const [query, setQuery] = useState('');
  const [resultPage, setResultPage] = useState(1);
  const [resultPages, setResultPages] = useState(1);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const items = (bundle: Row) => {
    const value = get(bundle, 'items') ?? get(bundle, 'bundleItems');
    return Array.isArray(value) ? value as Row[] : [];
  };
  const load = async () => {
    try {
      setBundles(unwrapList(await api('api/product-bundles/get-all')));
    } catch (error: any) {
      show(error.message, 'error');
    }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => { window.cancelAnimationFrame(frame); previous?.focus(); };
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    setResults([]);
    if (!open || term.length < 2) { setSearching(false); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const response = await api('api/Product/search', {
          query: { keyword: term, page: resultPage, pageSize: 50 }, signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setResults(unwrapList(response));
          setResultPages(totalPages(response, 50));
        }
      } catch (error: any) {
        if (!controller.signal.aborted) show(error.message || 'جست‌وجوی محصول ناموفق بود.', 'error');
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, query, resultPage, show]);

  const manage = (bundle: Row) => {
    const existing = items(bundle);
    const nextRows = new Map<number, Row>();
    for (const item of existing) {
      const id = Number(get(item, 'productId'));
      if (id > 0) nextRows.set(id, {
        productId: id,
        productName: get(item, 'productName') ?? get(item, 'name') ?? `محصول ${id}`,
        productCode: get(item, 'productCode') ?? '',
      });
    }
    setActive(bundle);
    setChosen(new Set(nextRows.keys()));
    setSelectedProducts(nextRows);
    setResults([]);
    setQuery('');
    setResultPage(1);
    setResultPages(1);
    setOpen(true);
  };
  const closeEditor = async () => {
    if (busy) return;
    const original = new Set<number>(items(active ?? {}).map(item => Number(get(item, 'productId'))));
    const changed = original.size !== chosen.size || [...original].some(id => !chosen.has(id));
    if (changed && !(await confirm({ title: 'انتخاب ذخیره‌نشده', message: 'تغییرهای انتخاب محصول ذخیره نشده‌اند. بدون ذخیره بستن پنجره؟', confirmLabel: 'بستن بدون ذخیره', danger: true }))) return;
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeEditor(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, chosen, active]);
  const toggleProduct = (product: Row) => {
    const id = productId(product);
    if (!id) return;
    const next = new Set(chosen);
    const nextRows = new Map(selectedProducts);
    if (next.has(id)) { next.delete(id); nextRows.delete(id); }
    else { next.add(id); nextRows.set(id, product); }
    setChosen(next);
    setSelectedProducts(nextRows);
  };
  const removeProduct = (id: number) => {
    const next = new Set(chosen);
    next.delete(id);
    setChosen(next);
    setSelectedProducts(current => {
      const nextRows = new Map(current);
      nextRows.delete(id);
      return nextRows;
    });
  };
  const save = async () => {
    if (!active || busy) return;
    const bundleId = Number(get(active, 'productBundleId'));
    const existing = new Set<number>(items(active).map(item => Number(get(item, 'productId'))));
    const removed = [...existing].filter(id => !chosen.has(id));
    if (removed.length && !(await confirm({ title: 'حذف محصولات از باندل', message: `${removed.length.toLocaleString('fa-IR')} محصول از این باندل حذف می‌شود. ادامه می‌دهید؟`, confirmLabel: 'حذف محصولات', danger: true }))) return;
    setBusy(true);
    try {
      const result = await api<{ itemCount: number }>(`api/admin/catalog-settings/bundles/${bundleId}/items`, {
        method: 'PUT', body: { productIds: [...chosen] },
      });
      show(`${Number(result.itemCount ?? chosen.size).toLocaleString('fa-IR')} محصول باندل به‌صورت یک‌جا ذخیره شد.`);
      setOpen(false);
      await load();
    } catch (error: any) {
      show(error.message, 'error');
    } finally { setBusy(false); }
  };

  return <div className={styles.bundleWorkspace}>
    <div className="page-head"><div><div className="eyebrow">فروش</div><h1>باندل‌های محصول</h1><p>محتوای هر باندل را جست‌وجو و یک‌جا ذخیره کنید.</p></div></div>
    <div className="bundle-grid">{bundles.map(bundle => <article className="card bundle-card" key={get(bundle, 'productBundleId')}>
      <div className="bundle-icon"><Tag/></div>
      <div><h3>{get(bundle, 'title')}</h3><p>{get(bundle, 'description') || 'بدون توضیح'}</p></div>
      <div className="bundle-products">{items(bundle).slice(0, 4).map(item => <span key={get(item, 'productBundleItemId')}>{get(item, 'productName') ?? `محصول ${get(item, 'productId')}`}</span>)}{!items(bundle).length && <span>محصولی اضافه نشده</span>}</div>
      <footer><b>{Number(get(bundle, 'price') ?? 0).toLocaleString('fa-IR')} ریال</b><button type="button" className="primary" onClick={() => manage(bundle)}>مدیریت محصولات</button></footer>
    </article>)}</div>
    {open && active && <div className="modal-layer" onMouseDown={event => { if (event.target === event.currentTarget) closeEditor(); }}>
      <div className="modal assignment-modal" role="dialog" aria-modal="true" aria-labelledby="bundle-dialog-title" onMouseDown={event => event.stopPropagation()}>
        <header><div><b id="bundle-dialog-title">محصولات باندل</b><span>{get(active, 'title')}</span></div><button type="button" aria-label="بستن پنجره" onClick={closeEditor} disabled={busy}>×</button></header>
        <div className="entity-search"><Search size={16}/><input ref={searchInputRef} type="search" value={query} onChange={event => { setQuery(event.target.value); setResultPage(1); }} placeholder="نام یا کد محصول را وارد کنید…"/><span>{chosen.size.toLocaleString('fa-IR')} انتخاب</span></div>
        {searching ? <div className="loading" role="status"><i/><span>در حال جست‌وجوی محصولات…</span></div> : query.trim().length < 2 ? <div className="empty small">برای پیدا کردن محصول، دست‌کم دو نویسه از نام یا کد آن را جست‌وجو کنید.</div> : results.length ? <><div className="entity-grid">{results.map(product => { const id = productId(product); const selected = chosen.has(id); return <button type="button" className={selected ? 'selected' : ''} onClick={() => toggleProduct(product)} key={id}><span className="entity-check">{selected ? '✓' : ''}</span><div><b>{productName(product)}</b><small>{get(product, 'productCode') ?? 'بدون کد'} · {get(product, 'categoryName') ?? 'بدون دسته'}</small></div></button>; })}</div>{resultPages > 1 && <div className="catalog-pagination"><button type="button" className="ghost" disabled={resultPage <= 1 || searching} onClick={() => setResultPage(page => page - 1)}>قبلی</button><span>صفحهٔ {resultPage.toLocaleString('fa-IR')} از {resultPages.toLocaleString('fa-IR')}</span><button type="button" className="ghost" disabled={resultPage >= resultPages || searching} onClick={() => setResultPage(page => page + 1)}>بعدی</button></div>}</> : <div className="empty small">محصولی با این نام یا کد پیدا نشد.</div>}
        {!!selectedProducts.size && <section className="bundle-selected" aria-label="محصول‌های انتخاب‌شده"><h3>محصول‌های انتخاب‌شده</h3><div>{[...selectedProducts.entries()].map(([id, product]) => <button type="button" key={id} onClick={() => removeProduct(id)} aria-label={`حذف ${productName(product)} از انتخاب`}>{productName(product)} <span aria-hidden="true">×</span></button>)}</div></section>}
        <footer><span>{chosen.size.toLocaleString('fa-IR')} محصول انتخاب شده</span><button type="button" className="ghost" onClick={closeEditor} disabled={busy}>انصراف</button><button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره محصولات باندل'}</button></footer>
      </div>
    </div>}
  </div>;
}
export function BrandsWorkspace() {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [brands, setBrands] = useState<Row[]>([]);
  const [brandsLoading, setBrandsLoading] = useState(true);
  const [brandsError, setBrandsError] = useState("");
  const [active, setActive] = useState<Row | null>(null);
  const [products, setProducts] = useState<Row[]>([]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [chosenRows, setChosenRows] = useState<Map<number, Row>>(new Map());
  const [keyword, setKeyword] = useState('');
  const [resultPage, setResultPage] = useState(1);
  const [resultPages, setResultPages] = useState(1);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const modalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchRequest = useRef(0);
  const searchController = useRef<AbortController | null>(null);

  const loadBrands = useCallback(async () => {
    setBrandsLoading(true);
    setBrandsError("");
    try {
      setBrands(unwrapList(await api("api/brands/get-all")));
    } catch (error) {
      setBrandsError(error instanceof Error ? error.message : "دریافت برندها ناموفق بود.");
    } finally {
      setBrandsLoading(false);
    }
  }, []);
  useEffect(() => { void loadBrands(); }, [loadBrands]);

  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      previous?.focus();
    };
  }, [active]);

  const search = async (pageToLoad = resultPage) => {
    const term = keyword.trim();
    if (!term) { setProducts([]); setSearchError(""); return; }
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    const request = ++searchRequest.current;
    setSearching(true);
    setSearchError("");
    try {
      const result = await api("api/Product/search", {
        query: { keyword: term, page: pageToLoad, pageSize: 50 },
        signal: controller.signal,
      });
      if (request !== searchRequest.current || controller.signal.aborted) return;
      const brandId = Number(get(active ?? {}, "brandId"));
      setProducts(unwrapList(result).filter((product) => Number(get(product, "brandId")) !== brandId));
      setResultPages(totalPages(result, 50));
    } catch (error) {
      if (request === searchRequest.current && !controller.signal.aborted) {
        setSearchError(error instanceof Error ? error.message : "جست‌وجوی محصول ناموفق بود.");
      }
    } finally {
      if (request === searchRequest.current) setSearching(false);
    }
  };

  const closeEditor = async () => {
    if (busy) return;
    if (chosen.size && !(await confirm({ title: 'انتخاب ذخیره‌نشده', message: `${chosen.size.toLocaleString("fa-IR")} انتخاب ذخیره نشده است. پنجره بسته شود؟`, confirmLabel: 'بستن بدون ذخیره', danger: true }))) return;
    searchController.current?.abort();
    searchRequest.current++;
    setActive(null);
    setProducts([]);
    setChosen(new Set());
    setChosenRows(new Map());
    setSearchError("");
  };

  const trapModalFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = Array.from(
      modalRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    ).filter((element) => element.getClientRects().length > 0);
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const select = (next: Set<number>) => {
    setChosen(next);
    setChosenRows((current) => {
      const updated = new Map(current);
      for (const product of products) {
        const id = productId(product);
        if (next.has(id)) updated.set(id, product);
        else updated.delete(id);
      }
      return updated;
    });
  };

  const save = async () => {
    if (!active) return;
    const brandId = Number(get(active, 'brandId'));
    const targets = Array.from(chosenRows.values()).filter((product) => Number(get(product, 'brandId')) !== brandId);
    if (!targets.length) { show('محصول جدیدی برای اختصاص به برند انتخاب نشده است.', 'error'); return; }
    setBusy(true);
    try {
      const result = await api<{ assignedCount: number }>(`api/admin/catalog-settings/brands/${brandId}/products`, {
        method: 'PUT', body: { productIds: targets.map(productId) },
      });
      show(`${Number(result.assignedCount ?? targets.length).toLocaleString('fa-IR')} محصول به‌صورت یک‌جا به برند اختصاص یافت.`);
      searchController.current?.abort();
      searchRequest.current++;
      setActive(null); setProducts([]); setChosen(new Set()); setChosenRows(new Map());
    } catch (error: any) { show(error.message, 'error'); }
    finally { setBusy(false); }
  };

  return <div className={styles.brandWorkspace}>
    <div className="page-head"><div><div className="eyebrow">کاتالوگ</div><h1>برندها و محصولات</h1><p>نام یا کد محصول را جست‌وجو کنید و به برند دلخواه اختصاص دهید.</p></div></div>
    {brandsLoading ? <div className="card loading" role="status"><i/><span>در حال دریافت برندها…</span></div> : brandsError ? <div className="card error-state" role="alert"><b>دریافت برندها ناموفق بود</b><span>{brandsError}</span><button type="button" className="ghost" onClick={() => void loadBrands()}>تلاش دوباره</button></div> : brands.length ? <div className="brand-grid">{brands.map((brand) => { const name = String(get(brand, 'name') ?? 'برند'); const image = brandImage(get(brand, 'logoUrl')); return <article className="card brand-card" key={get(brand, 'brandId')}><div className="brand-avatar"><span aria-hidden="true">{name.slice(0, 1)}</span>{image && <img src={image} alt="" aria-hidden="true" onError={event => { event.currentTarget.hidden = true; }} />}</div><div><h3>{name}</h3><p>{get(brand, 'countryOfOrigin') || 'کشور سازنده ثبت نشده'}</p></div><button type="button" className="primary" onClick={() => { setActive(brand); setKeyword(''); setProducts([]); setSearchError(''); setChosen(new Set()); setChosenRows(new Map()); setResultPage(1); setResultPages(1); }}>افزودن محصول</button></article>; })}</div> : <div className="card empty"><b>برندی ثبت نشده است.</b></div>}
    {active && (
      <div className="modal-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) closeEditor(); }}>
        <div ref={modalRef} className="modal assignment-modal" role="dialog" aria-modal="true" aria-labelledby="brand-assignment-title" onKeyDown={trapModalFocus} onMouseDown={(event) => event.stopPropagation()}>
          <header>
            <div><b id="brand-assignment-title">افزودن محصول به برند {get(active, "name")}</b><span>نام یا کد کالا را جست‌وجو کنید. نتیجه‌ها از کل کاتالوگ دریافت می‌شوند.</span></div>
            <button type="button" aria-label="بستن پنجره" onClick={closeEditor} disabled={busy}>×</button>
          </header>
          <div className="entity-search">
            <Search size={16} />
            <input ref={searchInputRef} value={keyword} onChange={(event) => {
              setKeyword(event.target.value);
              setProducts([]);
              setSearchError("");
              setResultPage(1);
              setResultPages(1);
            }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(1); } }} placeholder="نام یا کد محصول" aria-label="جست‌وجوی محصول برای برند" />
            <button type="button" className="ghost" disabled={searching || !keyword.trim()} onClick={() => void search(1)}>{searching ? "در حال جست‌وجو..." : "جست‌وجو"}</button>
          </div>
          {searching ? <div className="loading" role="status"><i/><span>در حال جست‌وجوی محصولات…</span></div> : searchError ? <div className="error-state" role="alert"><span>{searchError}</span><button type="button" className="ghost" onClick={() => void search(1)}>تلاش دوباره</button></div> : products.length ? <Picker rows={products} selected={chosen} setSelected={select} placeholder="فیلتر در نتایج..." /> : <div className="empty small">{keyword.trim() ? "در این صفحه محصول قابل‌افزودنی پیدا نشد." : "نام یا کد محصول را وارد کنید."}</div>}
          {!searching && !searchError && resultPages > 1 && (
            <div className="catalog-pagination">
              <button type="button" className="ghost" disabled={resultPage <= 1} onClick={() => { const next = resultPage - 1; setResultPage(next); void search(next); }}>قبلی</button>
              <span>صفحهٔ {resultPage.toLocaleString("fa-IR")} از {resultPages.toLocaleString("fa-IR")}</span>
              <button type="button" className="ghost" disabled={resultPage >= resultPages} onClick={() => { const next = resultPage + 1; setResultPage(next); void search(next); }}>بعدی</button>
            </div>
          )}
          <footer>
            <span>{chosen.size.toLocaleString("fa-IR")} محصول انتخاب شده</span>
            <button type="button" className="ghost" onClick={closeEditor} disabled={busy}>انصراف</button>
            <button type="button" className="primary" disabled={busy || !chosen.size} onClick={() => void save()}>{busy ? "در حال ذخیره..." : "ثبت محصولات برند"}</button>
          </footer>
        </div>
      </div>
    )}
  </div>;
}
