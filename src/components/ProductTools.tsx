"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ProductSelection, type ProductHit } from "./ProductSelection";
import { ProductScopeHeader } from "./ProductScopeHeader";
import { useAdminNavigationConfirmation, useAdminUnsavedChanges } from "./AdminUnsavedChanges";
import styles from "./FeatureValuesWorkspace.module.css";
import { ProductReferenceField } from "./ProductReferenceField";
import { CatalogDropdown } from "./CatalogDropdown";
import { api, unwrapData, unwrapList } from "@/lib/api";
import { useToast } from "./Toast";
import { useConfirm } from "./ConfirmProvider";

type Tab = "seo" | "attributes" | "tags" | "similarity" | "upload";
const tabs: [Tab, string][] = [
  ["similarity", "مشابهت"],
  ["seo", "نمایش در جست‌وجو"],
  ["attributes", "ویژگی تنوع"],
  ["tags", "برچسب‌ها"],
  ["upload", "رسانه"],
];

function SelectedProductTools({ product, onChange }: { product: ProductHit; onChange: () => void }) {
  const [tab, setTab] = useState<Tab>("similarity");
  const confirmNavigation = useAdminNavigationConfirmation();
  return <>
    <ProductScopeHeader product={product} onChange={() => void confirmNavigation().then(allowed => { if (allowed) onChange(); })} />
    <div className={styles.tabs} role="group" aria-label="ابزارهای محصول">
      {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key}
        onClick={() => { if (tab !== key) void confirmNavigation().then(allowed => { if (allowed) setTab(key); }); }}>{label}</button>)}
    </div>
    {tab === "similarity" ? <Similarity productId={product.productId} />
      : tab === "seo" ? <Seo productId={product.productId} />
      : tab === "attributes" ? <Attributes productId={product.productId} />
      : tab === "tags" ? <Tags productId={product.productId} />
      : <Upload productId={product.productId} />}
  </>;
}

export function ProductTools() {
  const router = useRouter();
  const requested = Number(useSearchParams().get("productId"));
  return <ProductSelection title="ابزار پیشرفته محصول" initialProductId={Number.isSafeInteger(requested) && requested > 0 ? requested : undefined}
    onClear={() => router.replace("/admin/productTools")}>
    {(product, clear) => <SelectedProductTools key={product.productId} product={product} onChange={clear} />}
  </ProductSelection>;
}
const emptySeo = {
  productSEOId: 0,
  productId: 0,
  pageTitle: "",
  metaDescription: "",
  metaKeywords: "",
  slug: "",
  mainImageAltText: "",
  h1Tag: "",
  h2Tag: "",
};
function Seo({ productId: id }: { productId: number }) {
  const { show } = useToast();
  const [exists, setExists] = useState(false),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState({ ...emptySeo, productId: id });
  const request = useRef(0);
  const load = async () => {
    if (!id) {
      show("ابتدا محصول را انتخاب کنید.", "error");
      return;
    }
    const sequence = ++request.current;
    setBusy(true);
    setReady(false);
    try {
      const response = await api(`api/product-seo/get-by-product/${id}`);
      if (sequence !== request.current) return;
      setForm({ ...emptySeo, ...unwrapData(response), productId: id });
      setExists(true);
      setReady(true);
    } catch (error: any) {
      if (sequence !== request.current) return;
      if (error.status === 404) {
        setForm({ ...emptySeo, productId: id });
        setExists(false);
        setReady(true);
      } else show(error.message, "error");
    } finally {
      if (sequence === request.current) setBusy(false);
    }
  };
  const save = async () => {
    if (!ready || !id) return;
    if (!form.pageTitle.trim() || !form.slug.trim()) {
      show("عنوان صفحه و آدرس یکتا الزامی هستند.", "error");
      return;
    }
    const productId = id;
    const sequence = ++request.current;
    setBusy(true);
    try {
      await api(exists ? "api/product-seo/update" : "api/product-seo/create", {
        method: exists ? "PUT" : "POST",
        body: { ...form, productId },
      });
      if (sequence !== request.current) return;
      show("اطلاعات جست‌وجوی محصول ذخیره شد.");
      const response = await api(`api/product-seo/get-by-product/${productId}`);
      if (sequence !== request.current) return;
      setForm({ ...emptySeo, ...unwrapData(response), productId });
      setExists(true);
    } catch (error: any) {
      if (sequence === request.current) show(error.message, "error");
    } finally {
      if (sequence === request.current) setBusy(false);
    }
  };
  return (
    <div className="card tool-card seo-workspace">
      <div className="tool-query">
        <button
          className="ghost"
          disabled={!id || busy}
          onClick={() => void load()}
        >
          {busy ? "در حال دریافت…" : "بارگذاری اطلاعات"}
        </button>
      </div>
      {ready ? (
        <>
          <div className="seo-workspace-head">
            <h2>
              {exists
                ? "ویرایش نمایش محصول در جست‌وجو"
                : "اطلاعات جست‌وجوی جدید"}
            </h2>
            <small>
              تغییر محصول، اطلاعات فرم را پاک می‌کند تا اطلاعات کالاها با هم
              ترکیب نشوند.
            </small>
          </div>
          <div className="form-grid">
            {[
              ["pageTitle", "عنوان صفحه *"],
              ["slug", "آدرس یکتا *"],
              ["mainImageAltText", "توضیح تصویر اصلی"],
              ["h1Tag", "عنوان اصلی محصول"],
              ["h2Tag", "عنوان فرعی"],
              ["metaKeywords", "کلیدواژه‌ها"],
            ].map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  value={form[key as keyof typeof form]}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      [key]: event.target.value,
                    }))
                  }
                />
              </label>
            ))}
            <label className="span-2">
              <span>خلاصه در نتایج جست‌وجو</span>
              <textarea
                rows={5}
                value={form.metaDescription}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    metaDescription: event.target.value,
                  }))
                }
              />
            </label>
          </div>
          <aside className="seo-result-preview">
            <small>پیش‌نمایش متن نتیجه جست‌وجو</small>
            <b>{form.pageTitle || "عنوان محصول"}</b>
            <span dir="ltr">carnix.ir/product/{id}</span>
            <p>
              {form.metaDescription || "خلاصه محصول اینجا نمایش داده می‌شود."}
            </p>
          </aside>
          <div className="tool-foot">
            <button
              className="primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "در حال ذخیره…" : "ذخیره اطلاعات جست‌وجو"}
            </button>
          </div>
        </>
      ) : (
        <div className="empty small">
          <b>یک محصول را انتخاب و اطلاعاتش را بارگذاری کنید.</b>
          <span>با نام، کد یا شناسه می‌توانید محصول را پیدا کنید.</span>
        </div>
      )}
    </div>
  );
}
function useToolOptions(path: string) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);
  const reload = useCallback(async () => {
    const sequence = ++request.current;
    setLoading(true);
    setError("");
    try {
      const response = await api(path);
      if (sequence === request.current) setRows(unwrapList(response));
    } catch (cause) {
      if (sequence === request.current)
        setError(
          cause instanceof Error ? cause.message : "دریافت فهرست ناموفق بود.",
        );
    } finally {
      if (sequence === request.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);
  return { rows, loading, error, reload };
}

function ToolDataStatus({
  sources,
}: {
  sources: Array<{
    label: string;
    loading: boolean;
    error: string;
    reload: () => Promise<void>;
  }>;
}) {
  const failures = sources.filter((source) => source.error);
  if (failures.length)
    return (
      <div className="tool-data-status error" role="alert">
        <div>
          <b>دریافت اطلاعات مرجع ناموفق بود</b>
          <span>{failures.map((source) => source.label).join("، ")}</span>
        </div>
        {failures.map((source) => (
          <button
            type="button"
            key={source.label}
            onClick={() => void source.reload()}
          >
            تلاش دوباره برای {source.label}
          </button>
        ))}
      </div>
    );
  if (sources.some((source) => source.loading))
    return (
      <div className="tool-data-status loading" role="status">
        <i />
        <span>در حال آماده‌سازی فهرست‌های انتخاب…</span>
      </div>
    );
  return null;
}

function Attributes({ productId }: { productId: number }) {
  const { confirm } = useConfirm();
  const skuSource = useToolOptions(`api/admin/product-skus/manage-by-product/${productId}`);
  const featureSource = useToolOptions("api/FeatureDefinition");
  const optionSource = useToolOptions("api/FeatureOption");
  const skus = skuSource.rows;
  const features = featureSource.rows;
  const options = optionSource.rows;
  const { show } = useToast();
  const [sku, setSku] = useState(""),
    [rows, setRows] = useState<any[]>([]),
    [f, setF] = useState<any>({
      featureId: "",
      optionId: "",
      valueText: "",
      valueNumeric: "",
      displayOrder: 0,
      isActive: true,
    });
  const load = async () => {
    if (!sku) {
      show("تنوع کالا را انتخاب کنید.", "error");
      return;
    }
    try {
      setRows(
        unwrapList(await api(`api/product-sku-attributes/get-by-sku/${sku}`)),
      );
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  const add = async () => {
    if (!sku || !f.featureId) {
      show("تنوع کالا و ویژگی را انتخاب کنید.", "error");
      return;
    }
    try {
      await api("api/product-sku-attributes/create", {
        method: "POST",
        body: {
          skuId: +sku,
          featureId: +f.featureId,
          optionId: f.optionId ? +f.optionId : null,
          valueText: f.valueText || null,
          valueNumeric: f.valueNumeric === "" ? null : +f.valueNumeric,
          displayOrder: +f.displayOrder,
          isActive: !!f.isActive,
        },
      });
      show("ویژگی SKU اضافه شد.");
      load();
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  const del = async (id: any) => {
    if (!(await confirm({ title: 'حذف ویژگی تنوع کالا', message: 'این ویژگی از تنوع کالا حذف شود؟', confirmLabel: 'حذف ویژگی', danger: true }))) return;
    try {
      await api(`api/product-sku-attributes/delete/${id}`, {
        method: "DELETE",
      });
      show("حذف شد.");
      load();
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  return (
    <div className="card tool-card">
      <ToolDataStatus
        sources={[
          { label: "تنوع‌های کالا", ...skuSource },
          { label: "ویژگی‌ها", ...featureSource },
          { label: "گزینه‌های ویژگی", ...optionSource },
        ]}
      />
      <div className="tool-query">
        <CatalogDropdown
          label="تنوع کالا"
          searchable
          value={sku}
          options={skus.map((item) => ({
            value: String(item.id),
            label: item.skuCode || `تنوع ${item.id}`,
          }))}
          placeholder="انتخاب کد تنوع"
          disabled={skuSource.loading || !!skuSource.error}
          onChange={(value) => {
            setSku(value);
            setRows([]);
          }}
        />
        <button className="ghost" onClick={load}>
          بارگذاری
        </button>
      </div>
      <div className="form-grid compact-2">
        <CatalogDropdown
          label="ویژگی"
          searchable
          value={String(f.featureId)}
          options={features.map((item) => ({
            value: String(item.featureDefinitionId),
            label: item.name,
          }))}
          placeholder="انتخاب ویژگی"
          disabled={featureSource.loading || !!featureSource.error}
          onChange={(value) => setF({ ...f, featureId: value, optionId: "" })}
        />
        <CatalogDropdown
          label="گزینه ویژگی"
          searchable
          value={String(f.optionId)}
          options={[
            { value: "", label: "مقدار آزاد" },
            ...options
              .filter((item) => Number(item.featureId) === Number(f.featureId))
              .map((item) => ({
                value: String(item.featureOptionId),
                label: item.name,
              })),
          ]}
          placeholder="انتخاب گزینه"
          disabled={
            optionSource.loading || !!optionSource.error || !f.featureId
          }
          onChange={(value) => setF({ ...f, optionId: value })}
        />
        <label>
          <span>مقدار متنی</span>
          <input
            value={f.valueText}
            onChange={(e) => setF({ ...f, valueText: e.target.value })}
          />
        </label>
        <label>
          <span>مقدار عددی</span>
          <input
            type="number"
            value={f.valueNumeric}
            onChange={(e) => setF({ ...f, valueNumeric: e.target.value })}
          />
        </label>
      </div>
      <div className="tool-foot">
        <button className="primary" onClick={add}>
          افزودن ویژگی تنوع
        </button>
      </div>
      <MiniTable
        rows={rows.map((row) => ({
          ...row,
          skuName:
            skus.find((item) => Number(item.id) === Number(row.skuId))
              ?.skuCode || `تنوع ${row.skuId ?? "—"}`,
          featureName:
            features.find(
              (item) =>
                Number(item.featureDefinitionId) === Number(row.featureId),
            )?.name || `ویژگی ${row.featureId ?? "—"}`,
          optionName: row.optionId
            ? options.find(
                (item) => Number(item.featureOptionId) === Number(row.optionId),
              )?.name || `گزینه ${row.optionId}`
            : "مقدار آزاد",
          displayValue: row.valueText || (row.valueNumeric ?? "—"),
        }))}
        cols={[
          "productSkuAttributeId",
          "skuName",
          "featureName",
          "optionName",
          "displayValue",
        ]}
        onDelete={(r) => del(r.productSkuAttributeId ?? r.id)}
      />
    </div>
  );
}
function Tags({ productId: product }: { productId: number }) {
  const { confirm } = useConfirm();
  const tagSource = useToolOptions("api/tags/get-all");
  const tags = tagSource.rows;
  const { show } = useToast();
  const [tag, setTag] = useState(""),
    [rows, setRows] = useState<any[]>([]);
  const load = async () => {
    if (!product) {
      show("محصول را انتخاب کنید.", "error");
      return;
    }
    try {
      setRows(
        unwrapList(await api(`api/product-tags/get-by-product/${product}`)),
      );
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  const add = async () => {
    if (!product || !tag) {
      show("محصول و برچسب را انتخاب کنید.", "error");
      return;
    }
    try {
      await api("api/product-tags/create", {
        method: "POST",
        body: { productId: +product, tagId: +tag },
      });
      show("تگ متصل شد.");
      load();
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  const del = async (id: any) => {
    if (!(await confirm({ title: 'حذف اتصال برچسب', message: 'اتصال این برچسب از محصول حذف شود؟', confirmLabel: 'حذف اتصال', danger: true }))) return;
    try {
      await api(`api/product-tags/delete/${id}`, { method: "DELETE" });
      show("اتصال تگ حذف شد.");
      load();
    } catch (e: any) {
      show(e.message, "error");
    }
  };
  return (
    <div className="card tool-card">
      <ToolDataStatus sources={[{ label: "برچسب‌ها", ...tagSource }]} />
      <div className="tool-query">
        <CatalogDropdown
          label="برچسب"
          searchable
          value={tag}
          options={tags.map((item) => ({
            value: String(item.tagId),
            label: item.name,
          }))}
          placeholder="انتخاب برچسب"
          disabled={tagSource.loading || !!tagSource.error}
          onChange={setTag}
        />
        <button className="ghost" onClick={load}>
          بارگذاری
        </button>
        <button className="primary" onClick={add}>
          اتصال تگ
        </button>
      </div>
      <MiniTable
        rows={rows.map((row) => ({
          ...row,
          tagName:
            tags.find((item) => Number(item.tagId) === Number(row.tagId))
              ?.name || `برچسب ${row.tagId ?? "—"}`,
        }))}
        cols={["productTagId", "productId", "tagName"]}
        onDelete={(r) => del(r.productTagId ?? r.id)}
      />
    </div>
  );
}
function Similarity({ productId }: { productId: number }) {
  const { confirm } = useConfirm();
  const { show } = useToast();
  const source = useToolOptions(`api/product-similarities/get-by-product/${productId}`);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [score, setScore] = useState("85");
  const [busy, setBusy] = useState(false);
  const mutation = useRef(false);
  useAdminUnsavedChanges(`similarity:${productId}`, busy || targetId !== null || score !== "85", "مشابهت قطعات");

  async function add() {
    if (mutation.current || source.loading) return;
    const percent = Number(score);
    if (!targetId || targetId === productId || !score.trim() || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      show("یک قطعهٔ دیگر و امتیازی بین ۰ تا ۱۰۰ وارد کنید.", "error");
      return;
    }
    mutation.current = true; setBusy(true);
    try {
      await api("api/product-similarities/create", { method: "POST", body: {
        productId1: productId, productId2: targetId, similarityScore: percent / 100, metricType: "manual",
      } });
      setTargetId(null); setScore("85"); show("ارتباط محصول مشابه ثبت شد.");
      await source.reload();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "ثبت مشابهت ناموفق بود.", "error");
    } finally { mutation.current = false; setBusy(false); }
  }

  async function remove(id: number) {
    if (!id || mutation.current) return;
    mutation.current = true;
    try {
      if (!(await confirm({ title: "حذف ارتباط محصول مشابه", message: "ارتباط این محصول مشابه حذف شود؟", confirmLabel: "حذف ارتباط", danger: true }))) return;
      setBusy(true);
      await api(`api/product-similarities/delete/${id}`, { method: "DELETE" });
      show("ارتباط حذف شد.");
      await source.reload();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "حذف مشابهت ناموفق بود.", "error");
    } finally { mutation.current = false; setBusy(false); }
  }

  return <section className="card tool-card" aria-label="ثبت مشابهت">
    <form className="form-grid compact-2" onSubmit={event => { event.preventDefault(); void add(); }}>
      <div className="span-2"><ProductReferenceField value={targetId} required label="قطعه مشابه"
        searchLabel="جست‌وجوی قطعه مشابه" onChange={value => { if (!busy) setTargetId(value); }} /></div>
      <label><span>امتیاز شباهت</span><input type="number" required min="0" max="100" step="any" value={score}
        disabled={busy} onChange={event => setScore(event.target.value)} /></label>
      <label><span>روش تعیین</span><input readOnly value="انتخاب دستی" /></label>
      <button className="primary" type="submit" disabled={busy || !targetId}>{busy ? "در حال ثبت…" : "ثبت مشابهت"}</button>
    </form>
    <div className={styles.sectionHeader}><h3>قطعات مرتبط</h3><span>{source.rows.length.toLocaleString("fa-IR")}</span></div>
    <ToolDataStatus sources={[{ label: "قطعات مرتبط", ...source }]} />
    {source.rows.length > 0 && <MiniTable
      rows={source.rows.map(row => ({
        ...row,
        productId2: Number(row.productId1) === productId ? row.product2Name || row.productId2 : row.product1Name || row.productId1,
        similarityScore: (100 * Number(row.similarityScore)).toLocaleString("fa-IR", { maximumFractionDigits: 2 }),
        metricType: row.metricType === "manual" ? "انتخاب دستی" : row.metricType,
      }))}
      cols={["productId2", "similarityScore", "metricType"]}
      onDelete={busy ? undefined : row => void remove(Number(row.productSimilarityId ?? row.id))} />}
  </section>;
}
function Upload({ productId }: { productId: number }) {
  const skuSource = useToolOptions(`api/admin/product-skus/manage-by-product/${productId}`);
  const skus = skuSource.rows;
  const { show } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingUpload = useRef<{
    file: File;
    productId: string;
    uploaded: any;
  } | null>(null);
  const [file, setFile] = useState<File | null>(null),
    [f, setF] = useState<any>({
      mediaType: "Image",
      productId: String(productId),
      skuId: "",
      caption: "",
      altText: "",
      displayOrder: 0,
      isPrimary: false,
      isActive: true,
    }),
    [result, setResult] = useState<any>(null),
    [busy, setBusy] = useState(false);
  const send = async () => {
    if (!f.productId) {
      show("محصول را انتخاب کنید.", "error");
      return;
    }
    if (!file) {
      show("فایل را انتخاب کنید.", "error");
      return;
    }
    setBusy(true);
    try {
      let uploaded =
        pendingUpload.current?.file === file &&
        pendingUpload.current.productId === f.productId
          ? pendingUpload.current.uploaded
          : null;
      if (!uploaded) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("MediaType", f.mediaType);
        fd.append("ProductId", f.productId);
        if (f.skuId) fd.append("SkuId", f.skuId);
        fd.append("Caption", f.caption);
        fd.append("AltText", f.altText);
        fd.append("DisplayOrder", String(f.displayOrder));
        fd.append("IsPrimary", String(f.isPrimary));
        fd.append("IsActive", String(f.isActive));
        const response = await api("api/product-medias/upload", {
          method: "POST",
          formData: fd,
        });
        uploaded = unwrapData(response);
        pendingUpload.current = { file, productId: f.productId, uploaded };
      }
      if (String(f.mediaType).toLowerCase() === "image" && f.productId) {
        const imageUrl = uploaded?.mediaUrl ?? uploaded?.media?.mediaUrl;
        if (!imageUrl)
          throw new Error(
            "فایل آپلود شد، اما آدرس تصویر برای ثبت در گالری دریافت نشد.",
          );
        await api("api/product-images/create", {
          method: "POST",
          body: {
            productId: Number(f.productId),
            imageUrl,
            title: f.caption || file.name,
            altText: f.altText || file.name,
            isMain: !!f.isPrimary,
            displayOrder: Number(f.displayOrder),
            imageType: f.isPrimary ? "Main" : "Gallery",
          },
        });
      }
      setResult(uploaded);
      setFile(null);
      pendingUpload.current = null;
      if (fileInput.current) fileInput.current.value = "";
      show("فایل و ارتباط آن با محصول ثبت شد.");
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card tool-card">
      <ToolDataStatus sources={[{ label: "تنوع‌های کالا", ...skuSource }]} />
      <div className="form-grid">
        <label className="span-2">
          <span>فایل</span>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={(e) => {
              const selected = e.target.files?.[0] || null;
              if (selected && selected.size > 20 * 1024 * 1024) {
                show("حجم فایل نباید بیشتر از ۲۰ مگابایت باشد.", "error");
                e.target.value = "";
                return;
              }
              pendingUpload.current = null;
              setResult(null);
              setFile(selected);
            }}
          />
          {file && (
            <small className="tool-file-selected">
              {file.name} ·{" "}
              {(file.size / 1024 / 1024).toLocaleString("fa-IR", {
                maximumFractionDigits: 1,
              })}{" "}
              مگابایت
            </small>
          )}
        </label>
        <CatalogDropdown
          label="تنوع کالا (اختیاری)"
          value={f.skuId}
          options={[
            { value: "", label: "بدون تنوع" },
            ...skus
              .filter((item) => Number(item.productId) === Number(f.productId))
              .map((item) => ({
                value: String(item.id),
                label: item.skuCode || `تنوع ${item.id}`,
              })),
          ]}
          placeholder="انتخاب تنوع"
          disabled={skuSource.loading || !!skuSource.error || !f.productId}
          onChange={(value) => setF({ ...f, skuId: value })}
        />
        <label>
          <span>ترتیب نمایش</span>
          <input
            type="number"
            value={f.displayOrder}
            onChange={(e) => setF({ ...f, displayOrder: +e.target.value })}
          />
        </label>
        <label>
          <span>عنوان رسانه</span>
          <input
            value={f.caption}
            onChange={(e) => setF({ ...f, caption: e.target.value })}
          />
        </label>
        <label>
          <span>توضیح تصویر</span>
          <input
            value={f.altText}
            onChange={(e) => setF({ ...f, altText: e.target.value })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={f.isPrimary}
            onChange={(e) => setF({ ...f, isPrimary: e.target.checked })}
          />
          <span>رسانه اصلی</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={f.isActive}
            onChange={(e) => setF({ ...f, isActive: e.target.checked })}
          />
          <span>فعال</span>
        </label>
      </div>
      <div className="tool-foot">
        <button className="primary" disabled={busy} onClick={send}>
          {busy ? "در حال آپلود..." : "آپلود فایل"}
        </button>
      </div>
      {result && (
        <div className="tool-success" role="status">
          <b>رسانه برای محصول ثبت شد.</b>
          <p>برای مدیریت گالری و تصویر اصلی به ویرایش محصول مراجعه کنید.</p>
        </div>
      )}
    </div>
  );
}
function MiniTable({
  rows,
  cols,
  onDelete,
}: {
  rows: any[];
  cols: string[];
  onDelete?: (r: any) => void;
}) {
  return (
    <div className="table-wrap mini-table">
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c}>
                {(
                  {
                    productSkuAttributeId: "شناسه",
                    skuId: "تنوع کالا",
                    skuName: "تنوع کالا",
                    featureId: "ویژگی",
                    featureName: "ویژگی",
                    optionId: "گزینه",
                    optionName: "نوع مقدار",
                    valueText: "مقدار متنی",
                    valueNumeric: "مقدار عددی",
                    displayValue: "مقدار ثبت‌شده",
                    productTagId: "شناسه اتصال",
                    productId: "محصول",
                    tagId: "برچسب",
                    tagName: "برچسب",
                    productSimilarityId: "شناسه",
                    productId1: "محصول اصلی",
                    productId2: "محصول مشابه",
                    similarityScore: "امتیاز",
                    metricType: "روش",
                  } as Record<string, string>
                )[c] || c}
              </th>
            ))}
            {onDelete && <th>عملیات</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c}>{r[c] === undefined ? "—" : String(r[c])}</td>
              ))}
              {onDelete && (
                <td>
                  <button className="table-button" onClick={() => onDelete(r)}>
                    حذف
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <div className="empty small">داده‌ای بارگذاری نشده است.</div>
      )}
    </div>
  );
}
// Test
