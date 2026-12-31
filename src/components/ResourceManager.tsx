"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import {
  Users,
  Box,
  CircleCheck,
  TriangleAlert,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  KeyRound,
  Check,
  ChevronDown,
  FileImage,
  ImagePlus,
  Copy,
  RefreshCw,
  Search,
  Plus,
  Upload,
  X,
  PackageOpen,
  SlidersHorizontal,
  ArrowDownUp,
} from "lucide-react";
import type { FieldDef, ResourceConfig } from "@/lib/types";
import { api, fillPath, unwrapData, unwrapList } from "@/lib/api";
import { AdminImage } from "./AdminImage";
import { useToast } from "./Toast";
import { useConfirm } from "./ConfirmProvider";
import { useAdminUnsavedChanges } from "./AdminUnsavedChanges";
import { ProductFeaturesEditor } from "./ProductFeaturesEditor";
import { ProductReferenceField } from "./ProductReferenceField";
import { CatalogDropdown, type DropdownOption } from "./CatalogDropdown";
import { PageSizePicker } from "./PageSizePicker";

import { ProductListControls, productColumns, type ProductColumn } from "./ProductListControls";
import catalogStyles from "./ProductListControls.module.css";
import editorStyles from "./ProductEditor.module.css";
import { CategoryCatalogControls, CategoryCatalogTable, type CategorySort, type CategoryStatus } from "./CategoryCatalog";
import categoryStyles from "./CategoryCatalog.module.css";
import campaignStyles from "./DiscountEditor.module.css";
import { PaymentConfiguration, ShippingSummary } from "./CheckoutMethodEditor";
import { BundleDraftItems, type BundleLine } from "./BundleDraftItems";
import { ProductEditorGallery } from "./ProductEditorGallery";
import { fetchProductImages, galleryImageId, norm, productImageList, resolveImageUrl, toGalleryImages, updateProductImage, uploadProductImage } from "@/lib/productImages";

type AnyRecord = Record<string, any>;
type FileMap = Record<string, File | undefined>;
type PreviewMap = Record<string, string | undefined>;
type CategoryOption = {
  id: number;
  name: string;
  parentId: number | null;
  record?: AnyRecord;
};
type BrandOption = { id: number; name: string };
type SupplierOption = { id: number; name: string };
type FeatureOption = { id: number; name: string; dataType: string };
type VehicleModelOption = { id: number; name: string; makeName: string };
type ProductEditorTab =
  | "details"
  | "images"
  | "features"
  | "description"
  | "vehicles"
  | "categoryProducts";

function editorStateSignature(
  form: AnyRecord,
  vehicleModelIds: number[],
  files: FileMap,
) {
  return JSON.stringify({
    form,
    vehicleModelIds: [...vehicleModelIds].sort((a, b) => a - b),
    files: Object.entries(files)
      .filter(([, file]) => Boolean(file))
      .map(([key, file]) => [key, file?.name, file?.size, file?.lastModified]),
  });
}

const productEditorTabs = [
  ["details", "اطلاعات اصلی"],
  ["images", "گالری تصاویر"],
  ["features", "ویژگی‌ها"],
  ["description", "توضیحات"],
  ["vehicles", "خودروهای سازگار"],
] as const;

function ProductEditorNavigation({ active, saved, onChange }: {
  active: ProductEditorTab;
  saved: boolean;
  onChange: (tab: ProductEditorTab) => void;
}) {
  return <nav className={editorStyles.tabs} aria-label="بخش‌های ویرایش قطعه">
    {productEditorTabs.map(([key, title]) => {
      const unavailable = !saved && (key === "images" || key === "features");
      return <button type="button" key={key} aria-pressed={active === key} disabled={unavailable}
        title={unavailable ? "ابتدا اطلاعات اصلی قطعه را ذخیره کنید" : undefined}
        onClick={() => onChange(key)}>{title}</button>;
    })}
  </nav>;
}


function responsePageCount(response: unknown, pageSize: number) {
  const data = unwrapData(response) as AnyRecord | null;
  const explicit = Number(norm(data, "totalPages"));
  if (explicit > 0) return explicit;
  const total = Number(norm(data, "totalCount"));
  return total > 0 ? Math.ceil(total / pageSize) : 1;
}

function ProductDetailsPanel({ product }: { product: AnyRecord }) {
  const images = productImageList(product);
  const [selectedImage, setSelectedImage] = useState(0);
  const imageUrl = resolveImageUrl(
    images[selectedImage]?.imageUrl || norm(product, "imageUrl"),
  );
  const featureValues =
    norm(product, "resolvedFeatureValues") ??
    norm(product, "featureValues") ??
    norm(product, "features") ??
    [];
  const skus = norm(product, "skus") ?? norm(product, "productSkus") ?? [];
  const vehicleModels = norm(product, "vehicleModels") ?? [];
  const inventory = norm(product, "warehouseInventory") ?? [];
  const text = (key: string, fallback = "—") => {
    const value = norm(product, key);
    return value === null || value === undefined || value === ""
      ? fallback
      : String(value);
  };
  const money = (key: string, unit = "تومان") => {
    const value = norm(product, key);
    return value === null || value === undefined || value === ""
      ? "—"
      : `${Number(value).toLocaleString("fa-IR")} ${unit}`;
  };
  const displayToman = (rawRial: unknown) => {
    const rial = Number(rawRial);
    if (!Number.isFinite(rial) || rial <= 0) return "—";
    const toman = Math.ceil(rial / 10 / 10_000) * 10_000;
    return `${toman.toLocaleString("fa-IR")} تومان`;
  };
  const displayBase =
    Number(norm(product, "displayBasePrice")) > 0
      ? money("displayBasePrice")
      : displayToman(norm(product, "basePrice"));
  const effectivePrice = norm(product, "effectivePriceRial");
  const displaySale =
    Number(norm(product, "displayPrice")) > 0
      ? money("displayPrice")
      : effectivePrice !== undefined
        ? displayToman(effectivePrice)
        : displayBase;
  const priceLabel = displaySale;
  const featureValueText = (feature: AnyRecord) => {
    const option =
      norm(feature, "optionName") ??
      norm(norm(feature, "featureOption"), "name");
    if (option) return String(option);
    const stringValue = norm(feature, "valueString");
    if (
      stringValue !== undefined &&
      stringValue !== null &&
      String(stringValue).trim() &&
      String(stringValue).trim() !== "-"
    )
      return String(stringValue);
    const numericValue = norm(feature, "valueNumeric");
    if (numericValue !== undefined && numericValue !== null)
      return `${numericValue}${norm(feature, "unit") ? ` ${norm(feature, "unit")}` : ""}`;
    const booleanValue = norm(feature, "valueBoolean");
    if (booleanValue !== undefined && booleanValue !== null)
      return booleanValue ? "بله" : "خیر";
    return "";
  };
  const populatedFeatureValues = Array.isArray(featureValues)
    ? [
        {
          featureId: -1,
          featureName: "برند",
          valueString: text("brandName", "ثبت نشده"),
          source: "Product",
        },
        ...featureValues.filter(
          (feature: AnyRecord) =>
            featureValueText(feature) &&
            norm(feature, "featureName") !== "برند",
        ),
      ]
    : [];
  const inventoryRows = Array.isArray(inventory) ? inventory : [];
  const physicalStock = inventoryRows.reduce((sum, item) =>
    sum + Number(norm(item, "quantity") ?? norm(item, "physicalQuantity") ?? 0), 0);
  const reservedStock = inventoryRows.reduce((sum, item) => sum + Number(norm(item, "reservedQuantity") ?? 0), 0);
  const totalAvailable = inventoryRows.reduce(
    (sum: number, item: AnyRecord) => {
      const quantity = Number(
        norm(item, "quantity") ?? norm(item, "physicalQuantity") ?? 0,
      );
      const reserved = Number(norm(item, "reservedQuantity") ?? 0);
      return sum + Math.max(0, quantity - reserved);
    },
    0,
  );

  return (
    <div className="product-detail-view">
      <section className="product-detail-hero">
        <div className="product-detail-photo">
          {imageUrl ? (
            <AdminImage
              src={imageUrl}
              alt={text("productName", "تصویر محصول")}
              loading="eager"
            />
          ) : (
            <span className="admin-fallback-image" aria-hidden="true"><FileImage size={28} /></span>
          )}
        </div>
        <div className="product-detail-summary">
          <div className="product-detail-badges">
            {norm(product, "isActive") !== undefined && (
              <span
                className={`badge ${norm(product, "isActive") ? "ok" : "muted"}`}
              >
                {norm(product, "isActive") ? "فعال" : "غیرفعال"}
              </span>
            )}
            {norm(product, "isFeatured") && (
              <span className="badge info">ویژه</span>
            )}
            {!norm(product, "inventoryError") && (
              <span className={`badge ${totalAvailable > 0 ? "ok" : "muted"}`}>
                {totalAvailable > 0 ? "قابل فروش" : "ناموجود"}
              </span>
            )}
          </div>
          <h2>{text("productName", text("name"))}</h2>
          <p>
            {text(
              "shortDescription",
              "توضیح کوتاهی برای این محصول ثبت نشده است.",
            )}
          </p>
          <div className="product-detail-code">
            <span>کد محصول</span>
            <b dir="ltr">{text("productCode")}</b>
            <span>شناسه</span>
            <b>{text("productId")}</b>
          </div>
          <strong className="product-detail-price">{priceLabel}</strong>
        </div>
      </section>

      {images.length > 0 && (
        <section className="product-detail-section">
          <div className="product-detail-section-heading">
            <h3>گالری تصاویر</h3>
            <span>{images.length.toLocaleString("fa-IR")} تصویر</span>
          </div>
          <div className="product-detail-gallery">
            {images.map((image: AnyRecord, index: number) => (
              <figure
                className={selectedImage === index ? "selected" : ""}
                key={String(
                  norm(image, "productImageId") ??
                    norm(image, "imageId") ??
                    index,
                )}
              >
                <button
                  type="button"
                  aria-label={`نمایش تصویر ${index + 1}`}
                  aria-pressed={selectedImage === index}
                  onClick={() => setSelectedImage(index)}
                >
                  <AdminImage
                    src={resolveImageUrl(image.imageUrl)}
                    alt={String(
                      norm(image, "altText") ??
                        norm(image, "title") ??
                        text("productName"),
                    )}
                  />
                  {image.isMain && (
                    <span className="gallery-main-label">تصویر اصلی</span>
                  )}
                </button>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="product-detail-cards">
        <article>
          <h3>قیمت و موجودی</h3>
          <dl>
            <div>
              <dt>قیمت پایه</dt>
              <dd>{money("basePrice", "ریال")}</dd>
            </div>
            <div>
              <dt>قیمت فروش</dt>
              <dd>{displaySale}</dd>
            </div>
            <div>
              <dt>موجودی کل / رزرو</dt>
              <dd>{norm(product, "inventoryError") ? "دریافت نشد" : `${physicalStock.toLocaleString("fa-IR")} / ${reservedStock.toLocaleString("fa-IR")}`}</dd>
            </div>
            <div>
              <dt>موجودی قابل فروش در انبارها</dt>
              <dd>
                {inventoryRows.length
                  ? totalAvailable.toLocaleString("fa-IR")
                  : norm(product, "inventoryError")
                    ? "دریافت نشد"
                    : "۰"}
              </dd>
            </div>
            <div>
              <dt>حداکثر خرید</dt>
              <dd>{text("maxPurchaseQuantity")}</dd>
            </div>
          </dl>
        </article>
        <article>
          <h3>دسته‌بندی و برند</h3>
          <dl>
            <div>
              <dt>دسته‌بندی</dt>
              <dd>{text("categoryName", text("categoryId"))}</dd>
            </div>
            <div>
              <dt>برند</dt>
              <dd>{text("brandName", text("brandId"))}</dd>
            </div>
            <div>
              <dt>تأمین‌کننده</dt>
              <dd>{text("supplierId")}</dd>
            </div>
            <div>
              <dt>وزن</dt>
              <dd>{text("weight")}</dd>
            </div>
          </dl>
        </article>
      </section>

      {inventoryRows.length > 0 && (
        <section className="product-detail-section">
          <div className="product-detail-section-heading">
            <h3>موجودی به تفکیک انبار</h3>
            <span>{inventoryRows.length.toLocaleString("fa-IR")} انبار</span>
          </div>
          <div className="product-detail-inventory">
            {inventoryRows.map((item: AnyRecord, index: number) => {
              const quantity = Number(
                norm(item, "quantity") ?? norm(item, "physicalQuantity") ?? 0,
              );
              const reserved = Number(norm(item, "reservedQuantity") ?? 0);
              const warehouseId = norm(item, "warehouseId");
              return (
                <div
                  key={String(
                    norm(item, "warehouseInventoryId") ?? warehouseId ?? index,
                  )}
                >
                  <b>{norm(item, "warehouseName") || "انبار بدون نام"}</b>
                  <span>کل: {quantity.toLocaleString("fa-IR")}</span>
                  <span>رزرو: {reserved.toLocaleString("fa-IR")}</span>
                  <strong>
                    قابل فروش:{" "}
                    {Math.max(0, quantity - reserved).toLocaleString("fa-IR")}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {text("fullDescription", "") && (
        <section className="product-detail-section">
          <h3>توضیحات کامل</h3>
          <p className="product-detail-description">
            {text("fullDescription", "")}
          </p>
        </section>
      )}
      {populatedFeatureValues.length > 0 && (
        <section className="product-detail-section">
          <div className="product-detail-section-heading">
            <h3>ویژگی‌های محصول</h3>
            <span>
              {populatedFeatureValues.length.toLocaleString("fa-IR")} ویژگی
              دارای مقدار
            </span>
          </div>
          <div className="product-detail-feature-grid">
            {populatedFeatureValues.map((feature: AnyRecord, index: number) => (
              <div key={String(norm(feature, "featureValueId") ?? index)}>
                <span>
                  {norm(feature, "featureName") ??
                    norm(norm(feature, "featureDefinition"), "name") ??
                    norm(feature, "name") ??
                    "ویژگی"}
                  {norm(feature, "source") === "Category"
                    ? " · ویژگی دسته"
                    : " · ویژگی محصول"}
                </span>
                <b>{featureValueText(feature)}</b>
              </div>
            ))}
          </div>
        </section>
      )}
      {Array.isArray(skus) && skus.length > 0 && (
        <section className="product-detail-section">
          <div className="product-detail-section-heading">
            <h3>SKUها</h3>
            <span>{skus.length.toLocaleString("fa-IR")} مورد</span>
          </div>
          <div className="product-detail-skus">
            {skus.map((sku: AnyRecord, index: number) => (
              <div key={String(norm(sku, "skuId") ?? norm(sku, "id") ?? index)}>
                <b dir="ltr">
                  {String(norm(sku, "skuCode") ?? `SKU ${index + 1}`)}
                </b>
                <span>
                  {Number(norm(sku, "price") ?? 0).toLocaleString("fa-IR")}{" "}
                  ریال
                </span>
                <span>موجودی: {String(norm(sku, "stockQuantity") ?? "—")}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {Array.isArray(vehicleModels) && vehicleModels.length > 0 && (
        <section className="product-detail-section">
          <h3>خودروهای سازگار</h3>
          <div className="product-detail-pills">
            {vehicleModels.map((vehicle: AnyRecord, index: number) => (
              <span key={String(norm(vehicle, "vehicleModelId") ?? index)}>
                {String(norm(vehicle, "vehicleMakeName") ?? "")}{" "}
                {String(
                  norm(vehicle, "vehicleModelName") ??
                    norm(vehicle, "name") ??
                    "",
                )}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function CategoryDetailsPanel({
  category,
  categories,
}: {
  category: AnyRecord;
  categories: CategoryOption[];
}) {
  const [productCount, setProductCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const id = Number(norm(category, "categoryId") ?? norm(category, "id"));
  const name = String(norm(category, "name") ?? "دسته‌بندی");
  const node = categories.find((item) => item.id === id);
  const parent = categories.find(
    (item) =>
      item.id ===
      (Number(norm(category, "parentCategoryId")) || node?.parentId),
  );
  const children = categories.filter((item) => item.parentId === id);
  const path: CategoryOption[] = [];
  let cursor = node;
  const seen = new Set<number>();
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    path.unshift(cursor);
    cursor = categories.find((item) => item.id === cursor?.parentId);
  }
  const image = resolveImageUrl(norm(category, "imageUrl"));
  useEffect(() => {
    let active = true;
    setProductCount(null);
    setCountError(false);
    api("api/Product/filtered", {
      query: { categoryId: id, includeInactive: true, page: 1, pageSize: 1 },
    })
      .then((response) => {
        const data = unwrapData(response);
        const total = Number(
          norm(data, "totalCount") ??
            norm(data, "total") ??
            unwrapList(data).length,
        );
        if (active) setProductCount(Number.isFinite(total) ? total : 0);
      })
      .catch(() => {
        if (active) setCountError(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <div className="category-detail-view">
      <section className="category-detail-hero">
        <div className="category-detail-image">
          {image ? (
            <img
              loading="lazy"
              decoding="async"
              src={image}
              alt={name}
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          ) : (
            <FileImage size={34} />
          )}
        </div>
        <div>
          <span className="category-detail-eyebrow">جزئیات دسته‌بندی</span>
          <h2>{name}</h2>
          <span
            className={
              norm(category, "isActive")
                ? "category-detail-status active"
                : "category-detail-status"
            }
          >
            {norm(category, "isActive") ? "فعال" : "غیرفعال"}
          </span>
        </div>
      </section>
      <section className="category-detail-section">
        <h3>مسیر دسته‌بندی</h3>
        <div className="category-detail-path">
          {path.length ? (
            path.map((item, index) => (
              <span key={item.id}>
                {index > 0 && <i>‹</i>}
                {item.name}
              </span>
            ))
          ) : (
            <span>دستهٔ اصلی</span>
          )}
        </div>
      </section>
      <section className="category-detail-stats">
        <article>
          <small>شناسه</small>
          <b>{id || "—"}</b>
        </article>
        <article>
          <small>ترتیب نمایش</small>
          <b>{String(norm(category, "displayOrder") ?? "—")}</b>
        </article>
        <article>
          <small>والد</small>
          <b>{parent?.name ?? "بدون والد"}</b>
        </article>
        <article>
          <small>تعداد زیر‌دسته</small>
          <b>{children.length.toLocaleString("fa-IR")}</b>
        </article>
        <article>
          <small>تعداد محصولات</small>
          <b>
            {productCount === null
              ? countError
                ? "دریافت نشد"
                : "در حال دریافت…"
              : productCount.toLocaleString("fa-IR")}
          </b>
        </article>
      </section>
      {String(norm(category, "description") ?? "").trim() && (
        <section className="category-detail-section">
          <h3>توضیحات</h3>
          <p>{String(norm(category, "description"))}</p>
        </section>
      )}
      {children.length > 0 && (
        <section className="category-detail-section">
          <h3>زیر‌دسته‌ها</h3>
          <div className="category-detail-children">
            {children.map((child) => (
              <span key={child.id}>{child.name}</span>
            ))}
          </div>
        </section>
      )}
      {(norm(category, "slug") ||
        norm(category, "metaTitle") ||
        norm(category, "metaDescription")) && (
        <section className="category-detail-section">
          <h3>تنظیمات جست‌وجو</h3>
          <dl>
            {norm(category, "slug") && (
              <div>
                <dt>نشانی</dt>
                <dd dir="ltr">{String(norm(category, "slug"))}</dd>
              </div>
            )}
            {norm(category, "metaTitle") && (
              <div>
                <dt>عنوان</dt>
                <dd>{String(norm(category, "metaTitle"))}</dd>
              </div>
            )}
            {norm(category, "metaDescription") && (
              <div>
                <dt>توضیحات متا</dt>
                <dd>{String(norm(category, "metaDescription"))}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
    </div>
  );
}

function CategoryProductsManager({
  categoryId,
  categoryName,
}: {
  categoryId: number;
  categoryName: string;
}) {
  const { show } = useToast();
  const [currentProducts, setCurrentProducts] = useState<AnyRecord[]>([]);
  const [products, setProducts] = useState<AnyRecord[]>([]);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [resultPage, setResultPage] = useState(1);
  const [resultPages, setResultPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentLoading, setCurrentLoading] = useState(true);
  const [currentError, setCurrentError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [brandOptions, setBrandOptions] = useState<BrandOption[]>([]);
  const [brandOptionsError, setBrandOptionsError] = useState("");
  const loadCurrent = useCallback(async () => {
    setCurrentLoading(true);
    setCurrentError("");
    try {
      const response = await api("api/Product/filtered", {
        query: {
          categoryId,
          includeInactive: true,
          page: 1,
          pageSize: 50,
          sortBy: "newest",
        },
      });
      setCurrentProducts(unwrapList(response));
    } catch (cause) {
      const message = cause instanceof Error
        ? cause.message
        : "دریافت محصول‌های فعلی دسته ناموفق بود.";
      setCurrentError(message);
      throw cause;
    } finally {
      setCurrentLoading(false);
    }
  }, [categoryId]);
  const loadBrandOptions = useCallback(async () => {
    setBrandOptionsError("");
    try {
      const response = await api("api/brands/get-all");
      setBrandOptions(
        unwrapList(response)
          .map((item: AnyRecord) => ({
            id: Number(norm(item, "brandId") ?? norm(item, "id")),
            name: String(norm(item, "name") ?? ""),
          }))
          .filter((item: BrandOption) => item.id > 0),
      );
    } catch (cause) {
      setBrandOptionsError(cause instanceof Error
        ? cause.message
        : "دریافت فهرست برندها ناموفق بود.");
    }
  }, []);
  useEffect(() => {
    void loadBrandOptions();
  }, [loadBrandOptions]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(
      () => {
        const request = search.trim()
          ? api("api/Product/search", {
              query: { keyword: search.trim(), page: resultPage, pageSize: 30 },
            })
          : api("api/Product/GetAll", { query: { page: resultPage, pageSize: 30 } });
        request
          .then((response) => {
            if (active) {
              setProducts(unwrapList(response));
              setResultPages(responsePageCount(response, 30));
            }
          })
          .catch((cause) => {
            if (active) {
              setProducts([]);
              setError(
                cause instanceof Error
                  ? cause.message
                  : "دریافت محصولات ناموفق بود.",
              );
            }
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      search.trim() ? 300 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, resultPage]);
  useEffect(() => {
    void loadCurrent().catch(() => undefined);
  }, [loadCurrent]);
  const currentIds = new Set(
    currentProducts.map((product) =>
      Number(norm(product, "productId") ?? norm(product, "id")),
    ),
  );
  const candidates = products.filter(
    (product) =>
      !currentIds.has(
        Number(norm(product, "productId") ?? norm(product, "id")),
      ),
  );
  const visible = candidates.filter((product) => {
    const brandId = Number(norm(product, "brandId")) || 0;
    const stock = Number(norm(product, "totalStock") ?? 0) > 0;
    return (
      (!brandFilter || brandId === Number(brandFilter)) &&
      (!stockFilter || stock === (stockFilter === "available"))
    );
  });
  const changeSelection = (id: number, checked: boolean) =>
    setSelectedIds((current) =>
      checked
        ? Array.from(new Set([...current, id]))
        : current.filter((item) => item !== id),
    );
  const assign = async () => {
    if (!selectedIds.length || currentLoading) return;
    setBusy(true);
    try {
      await api("api/Product/category/" + categoryId + "/assign-products", {
        method: "POST",
        body: { productIds: selectedIds },
      });
      show(
        selectedIds.length.toLocaleString("fa-IR") +
          " محصول به «" +
          categoryName +
          "» منتقل شد.",
      );
      setSelectedIds([]);
      try {
        await loadCurrent();
      } catch {
        show("انتقال انجام شد؛ اما بازخوانی فهرست دسته ناموفق بود. از دکمهٔ بازخوانی استفاده کنید.", "error");
      }
    } catch (cause) {
      show(
        cause instanceof Error ? cause.message : "انتقال محصولات ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };
  const titleOf = (product: AnyRecord) =>
    String(
      norm(product, "productName") ?? norm(product, "name") ?? "محصول بدون نام",
    );
  const idOfProduct = (product: AnyRecord) =>
    Number(norm(product, "productId") ?? norm(product, "id"));
  const imageOf = (product: AnyRecord) =>
    resolveImageUrl(norm(product, "imageUrl") ?? norm(product, "mainImageUrl"));
  return (
    <div className="category-products-panel">
      <section className="category-products-current">
        <div className="category-products-heading">
          <div>
            <h3>محصول‌های این دسته</h3>
            <span>
              {currentProducts.length.toLocaleString("fa-IR")} محصول
              {currentProducts.length === 50 ? " (۵۰ مورد اول)" : ""} در «
              {categoryName}»
            </span>
          </div>
          <button
            type="button"
            className="ghost"
            disabled={currentLoading}
            onClick={() => void loadCurrent().catch(() => undefined)}
          >
            {currentLoading ? "در حال بازخوانی…" : "بازخوانی"}
          </button>
        </div>
        {currentError && <p className="category-load-error" role="alert">دریافت فهرست محصول‌های فعلی ناموفق بود: {currentError}</p>}
        {currentLoading ? (
          <p role="status">در حال دریافت فهرست محصول‌های این دسته…</p>
        ) : currentError ? null : currentProducts.length ? (
          <div className="category-current-chips">
            {currentProducts.slice(0, 8).map((product) => (
              <span key={idOfProduct(product)}>{titleOf(product)}</span>
            ))}
            {currentProducts.length > 8 && (
              <small>
                و {(currentProducts.length - 8).toLocaleString("fa-IR")} مورد
                دیگر
              </small>
            )}
          </div>
        ) : (
          <p>هنوز محصولی در این دسته ثبت نشده است.</p>
        )}
      </section>
      <section className="category-product-search">
        <div className="category-products-heading">
          <div>
            <h3>افزودن محصول</h3>
            <span>
              محصول‌ها را جست‌وجو و برای انتقال به این دسته انتخاب کنید.
            </span>
          </div>
          <b>{selectedIds.length.toLocaleString("fa-IR")} انتخاب</b>
        </div>
        <label className="category-product-searchbox">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setResultPage(1); }}
            placeholder="نام محصول یا کد محصول را جست‌وجو کنید"
          />
        </label>
        <div className="category-product-filters">
          <CatalogDropdown
            value={brandFilter}
            options={[
              { value: "", label: "همه برندها" },
              ...brandOptions.map((brand) => ({
                value: String(brand.id),
                label: brand.name,
              })),
            ]}
            placeholder="همه برندها"
            searchable
            onChange={(value) => { setBrandFilter(value); setResultPage(1); }}
          />
          <CatalogDropdown
            value={stockFilter}
            options={[
              { value: "", label: "همه وضعیت‌های موجودی" },
              { value: "available", label: "موجود" },
              { value: "empty", label: "ناموجود" },
            ]}
            placeholder="همه وضعیت‌های موجودی"
            onChange={(value) => { setStockFilter(value); setResultPage(1); }}
          />
        </div>
        {brandOptionsError && <p className="category-load-error" role="alert">فهرست برندها بارگذاری نشد: {brandOptionsError} <button type="button" className="ghost" onClick={() => void loadBrandOptions()}>تلاش دوباره</button></p>}
        <div className="category-product-results">
          {loading ? (
            <div className="category-product-empty">
              در حال دریافت محصول‌ها...
            </div>
          ) : error ? (
            <div className="category-product-empty error">{error}</div>
          ) : visible.length ? (
            visible.map((product) => {
              const id = idOfProduct(product);
              const image = imageOf(product);
              return (
                <label
                  key={id}
                  className={selectedIds.includes(id) ? "selected" : ""}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(id)}
                    onChange={(event) =>
                      changeSelection(id, event.target.checked)
                    }
                  />
                  <span className="category-product-thumb">
                    {image ? (
                      <AdminImage src={image} alt="" />
                    ) : (
                      <FileImage size={21} />
                    )}
                  </span>
                  <span className="category-product-copy">
                    <b>{titleOf(product)}</b>
                    <small>
                      کد {String(norm(product, "productCode") ?? "—")} ·{" "}
                      {String(norm(product, "brandName") ?? "بدون برند")}
                    </small>
                  </span>
                  <span className="category-product-stock">
                    {Number(norm(product, "totalStock") ?? 0) > 0
                      ? "موجود"
                      : "ناموجود"}
                  </span>
                </label>
              );
            })
          ) : (
            <div className="category-product-empty">
              محصولی با این فیلترها پیدا نشد.
            </div>
          )}
        </div>
        {resultPages > 1 && !loading && !error && <nav className="pagination" aria-label="صفحه‌بندی محصولات قابل افزودن"><button type="button" disabled={resultPage <= 1} onClick={() => setResultPage(page => page - 1)}>قبلی</button><span>صفحهٔ {resultPage.toLocaleString("fa-IR")} از {resultPages.toLocaleString("fa-IR")}</span><button type="button" disabled={resultPage >= resultPages} onClick={() => setResultPage(page => page + 1)}>بعدی</button></nav>}
        <div className="category-product-footer">
          <small>
            تغییر دسته‌بندی، محصول را از دستهٔ فعلی به «{categoryName}» منتقل
            می‌کند.
          </small>
          <button
            type="button"
            className="primary"
            disabled={busy || currentLoading || !selectedIds.length}
            onClick={() => void assign()}
          >
            {busy ? "در حال انتقال..." : "انتقال محصول‌های انتخاب‌شده"}
          </button>
        </div>
      </section>
    </div>
  );
}

function ProductMultiReferenceField({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) {
  const idsKey = value.filter((id) => Number(id) > 0).map(Number).join(",");
  const [picked, setPicked] = useState<AnyRecord[]>([]);
  const [pickedLoadError, setPickedLoadError] = useState(false);
  const [pickedRetry, setPickedRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [results, setResults] = useState<AnyRecord[]>([]);
  const [resultPage, setResultPage] = useState(1);
  const [resultPages, setResultPages] = useState(1);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const ids = idsKey ? idsKey.split(",").map(Number) : [];
    let active = true;
    setPickedLoadError(false);
    Promise.allSettled(ids.map(async (id) => ({ id, row: unwrapData(await api(`api/Product/${id}`)) })))
      .then((settled) => {
        if (!active) return;
        const failures = settled.filter((item) => item.status === "rejected").length;
        setPickedLoadError(failures > 0);
        setPicked(settled.map((item, index) => item.status === "fulfilled"
          ? item.value.row
          : { productId: ids[index], productName: `محصول ${ids[index]}` }));
      });
    return () => { active = false; };
  }, [idsKey, pickedRetry]);
  const [searchError, setSearchError] = useState("");
  const [searchRetry, setSearchRetry] = useState(0);
  useEffect(() => {
    const term = query.trim();
    setResults([]);
    setSearchError("");
    setResultPages(1);
    setLoading(term.length >= 2);
    if (term.length < 2) { setResultPage(1); return; }
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api("api/Product/search", { query: { keyword: term, page: resultPage, pageSize: 15 } })
        .then((response) => { if (active) { setResults(unwrapList(response)); setResultPages(responsePageCount(response, 15)); } })
        .catch(() => { if (active) setSearchError("جست‌وجوی محصول ناموفق بود."); })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, searchRetry, resultPage]);
  const add = (product: AnyRecord) => {
    const id = Number(norm(product, "productId") ?? norm(product, "id"));
    if (!id || value.includes(id)) return;
    setPicked(current => [...current, product]);
    onChange([...value, id]);
    setQuery(""); setResults([]);
  };
  const remove = (id: number) => {
    setPicked(current => current.filter(item => Number(norm(item, "productId") ?? norm(item, "id")) !== id));
    onChange(value.filter(productId => productId !== id));
  };
  return <section className={campaignStyles.products} aria-label="قطعات منتخب">
    <div className={campaignStyles.productHeader}>
      <h3>قطعات منتخب</h3>
      <button className="ghost" type="button" aria-expanded={picking} onClick={() => {
        setPicking(open => !open); setQuery(""); setResultPage(1);
      }}>{picking ? "بستن انتخاب قطعه" : "＋ انتخاب قطعه"}</button>
    </div>
    {picking && <>
      <label className={campaignStyles.search}><Search size={16} aria-hidden="true" />
        <input type="search" aria-label="جست‌وجوی قطعه برای تخفیف" value={query}
          onChange={event => { setQuery(event.target.value); setResultPage(1); }} placeholder="نام یا کد قطعه" />
      </label>
      {loading && <small role="status">در حال جست‌وجو…</small>}
      {searchError && <p role="alert">{searchError} <button type="button" className="ghost" onClick={() => setSearchRetry(next => next + 1)}>تلاش مجدد</button></p>}
      {!loading && !searchError && query.trim().length >= 2 && !results.length && <small>قطعه‌ای پیدا نشد.</small>}
      {results.length > 0 && <div className="product-reference-results">{results.map((product, index) =>
        <button type="button" key={norm(product, "productId") ?? index} disabled={value.includes(Number(norm(product, "productId")))}
          onClick={() => add(product)}><strong>{norm(product, "productName") ?? norm(product, "name")}</strong><small>{norm(product, "productCode")}</small></button>
      )}</div>}
      {resultPages > 1 && <div className="product-reference-pagination">
        <button type="button" className="ghost" disabled={resultPage <= 1 || loading} onClick={() => setResultPage(page => page - 1)}>قبلی</button>
        <span>{resultPage.toLocaleString("fa-IR")} از {resultPages.toLocaleString("fa-IR")}</span>
        <button type="button" className="ghost" disabled={resultPage >= resultPages || loading} onClick={() => setResultPage(page => page + 1)}>بعدی</button>
      </div>}
    </>}
    {pickedLoadError && <p role="alert">مشخصات بعضی از قطعات دریافت نشد.
      <button type="button" className="ghost" onClick={() => setPickedRetry(next => next + 1)}>دریافت دوباره</button></p>}
    <ul className={campaignStyles.productList}>
      {value.map(id => {
        const product = picked.find(item => Number(norm(item, "productId") ?? norm(item, "id")) === id);
        const name = norm(product, "productName") ?? norm(product, "name") ?? `قطعه ${id.toLocaleString("fa-IR")}`;
        const price = norm(product, "basePrice");
        const image = resolveImageUrl(norm(product, "imageUrl") || productImageList(product ?? {})[0]?.imageUrl);
        return <li key={id}><AdminImage className={campaignStyles.thumbnail} src={image} alt="" />
          <div><b>{name}</b>{price != null && Number.isFinite(Number(price)) && <small>{Number(price).toLocaleString("fa-IR")} ریال</small>}</div>
          <button type="button" className="ghost" onClick={() => remove(id)} aria-label={`حذف ${name} از کمپین`}><X size={16} /></button>
        </li>;
      })}
    </ul>
    {value.length === 0 && <small>حداقل یک قطعه انتخاب کنید.</small>}
  </section>;
}

function BundleItemsManager({ bundleId, readOnly = false }: { bundleId: number; readOnly?: boolean }) {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [skuId, setSkuId] = useState("");
  const [skuOptions, setSkuOptions] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = unwrapData(await api(`api/product-bundles/manage/${bundleId}`));
      const data = response?.mainResults ?? response;
      setItems(unwrapList(data?.items));
      const price = norm(data, "price");
      setTotal(price == null ? null : Number(price));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "دریافت اقلام باندل ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, [bundleId]);

  useEffect(() => { void load(); }, [load]);

  const [skuState, setSkuState] = useState<'loading' | 'ready' | 'error'>('ready');
  const [skuRetry, setSkuRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setSkuId("");
    setSkuOptions([]);
    setSkuState(productId ? 'loading' : 'ready');
    if (!productId) return;
    void api(`api/admin/product-skus/get-by-product/${productId}`, { signal: controller.signal })
      .then(response => {
        if (!controller.signal.aborted) {
          setSkuOptions(unwrapList(response));
          setSkuState('ready');
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSkuState('error'); });
    return () => controller.abort();
  }, [productId, skuRetry]);

  const add = async () => {
    if (!productId || quantity < 1 || unitPrice < 0 || skuState !== "ready") return;
    setBusy(true);
    try {
      await api("api/product-bundle-items/create", { method: "POST", body: { productBundleItemId: 0, productBundleId: bundleId, productId, productSKUID: skuId ? Number(skuId) : null, quantity, unitPriceAtCreation: unitPrice } });
      show("محصول به باندل اضافه شد.");
      setProductId(null); setQuantity(1); setUnitPrice(0); setSkuId("");
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "افزودن محصول ناموفق بود.", "error");
    } finally { setBusy(false); }
  };

  const remove = async (item: AnyRecord) => {
    const id = Number(norm(item, "productBundleItemId") ?? norm(item, "id"));
    if (!id || !(await confirm({ title: "حذف محصول از باندل", message: "این محصول از باندل حذف شود؟", confirmLabel: "حذف محصول", danger: true }))) return;
    setBusy(true);
    try {
      await api(`api/product-bundle-items/delete/${id}`, { method: "DELETE" });
      show("محصول از باندل حذف شد.");
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "حذف محصول ناموفق بود.", "error");
    } finally { setBusy(false); }
  };

  return <section className="bundle-items-workspace" aria-label="قطعات بسته">
    <header><div><b>محصولات داخل باندل</b><small>تعداد قطعه و قیمت روز هر ردیف</small></div><button type="button" className="ghost" disabled={loading} onClick={() => void load()}><RefreshCw size={15} /> بازخوانی</button></header>
    {!readOnly && <div className="bundle-item-composer">
      <ProductReferenceField value={productId} required onChange={setProductId} />
      <label><span>تعداد *</span><input type="number" min="1" value={quantity} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))} /></label>
      <label><span>قیمت تاریخی واحد (اختیاری)</span><input type="number" min="0" value={unitPrice} onChange={(event) => setUnitPrice(Math.max(0, Number(event.target.value) || 0))} /></label>
      <label><span>تنوع محصول (اختیاری)</span><select value={skuId} onChange={(event) => setSkuId(event.target.value)} disabled={!productId || skuOptions.length === 0}><option value="">{!productId ? "ابتدا محصول را انتخاب کنید" : skuState === "loading" ? "در حال دریافت تنوع…" : skuState === "error" ? "دریافت تنوع ناموفق بود" : skuOptions.length ? "محصول ساده" : "برای این محصول تنوعی ثبت نشده"}</option>{skuOptions.map((sku) => <option key={String(norm(sku, "productSKUId") ?? norm(sku, "id"))} value={String(norm(sku, "productSKUId") ?? norm(sku, "id"))}>{String(norm(sku, "skuName") || norm(sku, "code") || norm(sku, "skuCode") || `SKU ${norm(sku, "productSKUId") ?? norm(sku, "id")}`)}</option>)}</select></label>{skuState === "error" && <button type="button" className="ghost" onClick={() => setSkuRetry(value => value + 1)}>دریافت دوباره تنوع</button>}
      <button type="button" className="primary" disabled={busy || !productId || quantity < 1 || skuState !== "ready"} onClick={() => void add()}>{busy ? "در حال ثبت…" : "افزودن به باندل"}</button>
    </div>}
    {loading ? <div className="bundle-items-state">در حال دریافت اقلام باندل…</div> : error ? <div className="bundle-items-state error"><span>{error}</span><button type="button" className="ghost" onClick={() => void load()}>تلاش مجدد</button></div> : items.length ? <div className="bundle-item-list">{items.map((item) => {
      const itemId = Number(norm(item, "productBundleItemId") ?? norm(item, "id"));
      const itemProductId = Number(norm(item, "productId"));
      const name = norm(item, "productName") || `قطعه ${itemProductId}`;
      const currentTotal = norm(item, "currentTotal");
      return <article key={itemId}><span className="bundle-item-icon"><PackageOpen size={20} /></span><div><b>{name}</b><small>شناسه محصول {itemProductId.toLocaleString("fa-IR")}{norm(item, "productSKUID") ? ` · SKU ${norm(item, "productSKUID")}` : ""}</small></div><dl><div><dt>تعداد</dt><dd>{Number(norm(item, "quantity") ?? 0).toLocaleString("fa-IR")}</dd></div><div><dt>جمع ردیف (ریال)</dt><dd>{currentTotal == null ? "—" : Number(currentTotal).toLocaleString("fa-IR")}</dd></div></dl>{!readOnly && <button type="button" className="danger-link" disabled={busy} onClick={() => void remove(item)} aria-label={`حذف ${name} از باندل`}><Trash2 size={17} /></button>}</article>;
    })}</div> : <div className="bundle-items-state"><PackageOpen size={28} /><b>هنوز محصولی داخل این باندل نیست.</b>{!readOnly && <span>از فرم بالا اولین محصول را اضافه کنید.</span>}</div>}
    {!loading && !error && items.length > 0 && <div className={campaignStyles.productHeader} aria-live="polite">
      <b>مجموع قیمت روز</b><span>{total == null ? "قیمت روز در دسترس نیست" : total.toLocaleString("fa-IR") + " ریال"}</span>
    </div>}
  </section>;
}

function ProductVehicleModelPicker({
  options,
  selected,
  loading,
  onChange,
}: {
  options: VehicleModelOption[];
  selected: number[];
  loading: boolean;
  onChange: (ids: number[]) => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = options.filter((option) =>
    `${option.makeName} ${option.name}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <section className="product-vehicle-picker">
      <div className="product-vehicle-picker-heading">
        <b>خودروهای سازگار</b>
        <small>{selected.length.toLocaleString("fa-IR")} مدل انتخاب‌شده</small>
      </div>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="جست‌وجوی برند یا مدل خودرو"
        aria-label="جست‌وجوی مدل‌های خودرو"
      />
      {loading ? (
        <small>در حال دریافت مدل‌های خودرو...</small>
      ) : (
        <div className="product-vehicle-options">
          {filtered.length ? (
            filtered.map((option) => (
              <label key={option.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(option.id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, option.id]
                        : selected.filter((id) => id !== option.id),
                    )
                  }
                />
                <span>
                  {option.makeName ? `${option.makeName} — ` : ""}
                  {option.name}
                </span>
              </label>
            ))
          ) : (
            <small>مدلی پیدا نشد.</small>
          )}
        </div>
      )}
      <small>برای حذف سازگاری، تیک همان مدل را بردارید.</small>
    </section>
  );
}

function recordId(value: any, key: string) {
  const candidates = [
    value,
    value?.data,
    value?.result,
    value?.data?.data,
    value?.data?.result,
  ];
  for (const source of candidates) {
    if (!source || typeof source !== "object") continue;
    const id =
      norm(source, key) ?? norm(source, "id") ?? norm(source, "recordId");
    if (id !== undefined && id !== null && id !== "") return id;
  }
  return undefined;
}

function ProductThumbnail({ value }: { value: unknown }) {
  const [failed, setFailed] = useState(false);
  const imagePath = typeof value === "string" ? value.trim() : "";
  if (failed || !imagePath || /no-image\.png\/?$/i.test(imagePath))
    return (
      <span className="product-table-image-placeholder">
        <FileImage size={26} aria-hidden="true" />
        <small>بدون تصویر</small>
      </span>
    );
  return (
    <img
      className="product-table-image"
      src={resolveImageUrl(imagePath)}
      alt="تصویر محصول"
      loading="lazy"
      decoding="async"
      width={96}
      height={96}
      onError={() => setFailed(true)}
    />
  );
}

const featureTypeName = (type: unknown) =>
  (
    ({
      Text: "متنی",
      Number: "عددی",
      Boolean: "بله / خیر",
      Select: "انتخابی",
      MultiSelect: "چند انتخابی",
    }) as Record<string, string>
  )[String(type)] || String(type || "نوع مشخص نشده");
function isAdminAccount(row: AnyRecord) {
  const roles = [row.roleName, row.role, ...(Array.isArray(row.roles) ? row.roles.map((role: AnyRecord | string) => typeof role === "string" ? role : role?.roleName ?? role?.name) : [])]
    .filter(Boolean).join(" ").toLocaleLowerCase();
  return roles.includes("admin") || roles.includes("مدیر") || Number(row.roleId) === 6;
}
function isActiveAccount(row: AnyRecord) {
  const value = row.isActive;
  return value === true || value === 1 || value === "1" || String(value).toLocaleLowerCase() === "true";
}

function UserAccountsTable({
  rows,
  query,
  onQuery,
  onCreate,
  roleFilter,
  roleOptions,
  onRoleFilter,
  onEdit,
  onDetails,
  onDelete,
  segment,
  counts,
  onSegmentChange,
  sortBy,
  onSortChange,
}: {
  rows: AnyRecord[];
  query: string;
  onQuery: (value: string) => void;
  onCreate: () => void;
  roleFilter: string;
  roleOptions: string[];
  onRoleFilter: (value: string) => void;
  onEdit: (row: AnyRecord) => void;
  onDetails: (row: AnyRecord) => void;
  onDelete: (row: AnyRecord) => void;
  segment: "all" | "admins" | "active" | "inactive";
  counts: Record<"all" | "admins" | "active" | "inactive", number>;
  onSegmentChange: (value: "all" | "admins" | "active" | "inactive") => void;
  sortBy: "newest" | "name" | "last-login";
  onSortChange: (value: "newest" | "name" | "last-login") => void;
}) {
  const [passwordUser, setPasswordUser] = useState<AnyRecord | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const segments = [
    ["all", "همه کاربران"],
    ["admins", "مدیران"],
    ["active", "فعال"],
    ["inactive", "غیرفعال"],
  ] as const;
  return (
    <div className="user-accounts-workspace">
      <h1 className={catalogStyles.srOnly}>حساب‌های کاربری</h1>
      <div className="user-accounts-controls">
        <div className="user-accounts-tabs" role="tablist" aria-label="فیلتر حساب‌های کاربری">
          {segments.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={segment === key}
              className={segment === key ? "active" : ""}
              onClick={() => onSegmentChange(key)}
            >
              {label}<span>{counts[key].toLocaleString("fa-IR")}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="user-accounts-toolbar">
        <label className="user-accounts-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" value={query} onChange={event => onQuery(event.target.value)} placeholder="نام، نام کاربری یا موبایل را جست‌وجو کنید" aria-label="جست‌وجوی حساب‌های کاربری" aria-keyshortcuts="/" />
          {query && <button type="button" onClick={() => onQuery("")} aria-label="پاک کردن جست‌وجو"><X size={15}/></button>}
        </label>
        <button type="button" className="user-accounts-tool-button" onClick={() => onSortChange(sortBy === "newest" ? "name" : sortBy === "name" ? "last-login" : "newest")} aria-label={`مرتب‌سازی کاربران: ${sortBy === "newest" ? "جدیدترین" : sortBy === "name" ? "نام کاربر" : "آخرین ورود"}`} title={`مرتب‌سازی: ${sortBy === "newest" ? "جدیدترین" : sortBy === "name" ? "نام کاربر" : "آخرین ورود"}`}><ArrowDownUp size={17}/></button>
        <div className="user-accounts-filter-wrap">
          <button type="button" className={`user-accounts-tool-button${roleFilter ? " active" : ""}`} aria-label="فیلتر نقش کاربران" aria-expanded={filtersOpen} title="فیلتر نقش" onClick={() => setFiltersOpen(open => !open)}><SlidersHorizontal size={17}/></button>
          {filtersOpen && <div className="user-accounts-filter-menu">
            <label><span>نقش کاربر</span><select value={roleFilter} onChange={event => onRoleFilter(event.target.value)}><option value="">همه نقش‌ها</option>{roleOptions.map(role => <option key={role} value={role}>{role}</option>)}</select></label>
            {roleFilter && <button type="button" onClick={() => onRoleFilter("")}>پاک‌کردن فیلتر</button>}
          </div>}
        </div>
        <button type="button" className="primary user-accounts-create" onClick={onCreate}><Plus size={16}/>کاربر جدید</button>
      </div>
      <div className="table-wrap">
      <table className="user-accounts-table">
        <thead>
          <tr>
            <th>کاربر</th>
            <th>شناسه</th>
            <th>موبایل</th>
            <th>نقش</th>
            <th>وضعیت</th>
            <th>عملیات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.userId}>
              <td>
                <div className="account-identity">
                  <span>
                    {String(row.name || row.userName || "ک").charAt(0)}
                  </span>
                  <div>
                    <b>
                      {[row.name, row.family].filter(Boolean).join(" ") ||
                        "نام ثبت نشده"}
                    </b>
                    <small>
                      {row.userName || "نام کاربری ثبت نشده"}
                    </small>
                  </div>
                </div>
              </td>
              <td>{Number(row.userId).toLocaleString("fa-IR")}</td>
              <td><span dir="ltr">{row.phoneNumber || "شماره ثبت نشده"}</span></td>
              <td>
                <span className="badge info">{row.roleName || "بدون نقش"}</span>
              </td>
              <td>{format(row.isActive, "boolean")}</td>
              <td>
                <div className="catalog-actions">
                  <button
                    onClick={() => onEdit(row)}
                    aria-label={`ویرایش کاربر ${row.userName}`}
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    onClick={() => onDetails(row)}
                    aria-label={`جزئیات کاربر ${row.userName}`}
                  >
                    <Eye size={18} />
                  </button>
                  <button
                    onClick={() => setPasswordUser(row)}
                    aria-label={`تغییر رمز کاربر ${row.userName}`}
                    title="تغییر رمز"
                  >
                    <KeyRound size={17} />
                  </button>
                  <button
                    className="delete"
                    onClick={() => onDelete(row)}
                    aria-label={`حذف کاربر ${row.userName}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="user-account-cards">
        {rows.map(row => {
          const title = [row.name, row.family].filter(Boolean).join(" ") || row.userName || "نام ثبت نشده";
          return <article className="user-account-card" key={row.userId}>
            <header><div className="account-identity"><span>{String(title).charAt(0)}</span><div><b>{title}</b><small>{row.userName} · #{row.userId}</small></div></div>{format(row.isActive, "boolean")}</header>
            <div className="user-account-card-meta"><span><small>نقش</small><b>{row.roleName || "بدون نقش"}</b></span><span><small>آخرین ورود</small><b>{format(row.lastLoginAt, "date")}</b></span></div>
            <div className="user-account-card-contact"><span dir="ltr">{row.phoneNumber || "شماره ثبت نشده"}</span><small dir="ltr">{row.email || "ایمیل ثبت نشده"}</small></div>
            <footer><button type="button" onClick={() => onEdit(row)}><Pencil size={15}/>ویرایش</button><button type="button" onClick={() => onDetails(row)}><Eye size={15}/>جزئیات</button><button type="button" onClick={() => setPasswordUser(row)}><KeyRound size={15}/>تغییر رمز</button><button type="button" className="danger" onClick={() => onDelete(row)}><Trash2 size={15}/>حذف</button></footer>
          </article>;
        })}
      </div>
      {passwordUser && <ChangeUserPasswordDialog user={passwordUser} onClose={() => setPasswordUser(null)} />}
    </div>
  );
}

function ChangeUserPasswordDialog({ user, onClose }: { user: AnyRecord; onClose: () => void }) {
  const { show } = useToast();
  const dialogRef = useRef<HTMLElement>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const closeRef = useRef(onClose);
  const savingRef = useRef(saving);
  closeRef.current = onClose;
  savingRef.current = saving;
  const name = [user.name, user.family].filter(Boolean).join(" ") || user.userName || "کاربر";

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = dialogRef.current?.querySelector<HTMLElement>("input");
    first?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingRef.current) { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
      const firstFocusable = focusable[0];
      const lastFocusable = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === firstFocusable) { event.preventDefault(); lastFocusable.focus(); }
      else if (!event.shiftKey && document.activeElement === lastFocusable) { event.preventDefault(); firstFocusable.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previous?.focus(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!/^[A-Za-z0-9]{8,1024}$/.test(password)) {
      setError("رمز باید حداقل ۸ نویسه و فقط شامل حروف انگلیسی و عدد باشد.");
      return;
    }
    if (password !== confirmation) { setError("رمز جدید و تکرار آن یکسان نیستند."); return; }
    setSaving(true);
    try {
      await api(`api/Users/ChangePassword/${encodeURIComponent(String(user.userId))}`, {
        method: "PUT",
        body: { newPassword: password, confirmPassword: confirmation },
      });
      show(`رمز عبور ${name} تغییر کرد. رمز تازه را از راه امن به کاربر برسانید.`, "ok");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تغییر رمز انجام نشد.");
    } finally { setSaving(false); }
  }

  return createPortal(
    <div className="modal-layer user-password-modal-layer" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section ref={dialogRef} className="modal user-password-modal" role="dialog" aria-modal="true" aria-labelledby="user-password-title" tabIndex={-1}>
        <header><div><strong id="user-password-title">تغییر رمز عبور</strong><span>{name} · {user.userName}</span></div><button type="button" className="ghost" disabled={saving} onClick={onClose} aria-label="بستن"><X size={18}/></button></header>
        <form onSubmit={event => void submit(event)}>
          <p>رمز جدید فقط به‌صورت هش ذخیره می‌شود. پس از ثبت، آن را از راه امن در اختیار کاربر بگذارید.</p>
          <label><span>رمز جدید</span><div className="user-password-input"><input autoComplete="new-password" dir="ltr" type={visible ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} minLength={8} maxLength={1024} required/><button type="button" onClick={() => setVisible(value => !value)} aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
          <label><span>تکرار رمز جدید</span><input autoComplete="new-password" dir="ltr" type={visible ? "text" : "password"} value={confirmation} onChange={event => setConfirmation(event.target.value)} minLength={8} maxLength={1024} required/></label>
          <small>حداقل ۸ نویسه؛ فقط حروف انگلیسی و عدد.</small>
          {error && <div className="user-password-error" role="alert">{error}</div>}
          <footer><button type="button" className="ghost" disabled={saving} onClick={onClose}>انصراف</button><button type="submit" className="primary" disabled={saving}>{saving ? "در حال ذخیره…" : "ثبت رمز جدید"}</button></footer>
        </form>
      </section>
    </div>, document.body
  );
}
function RoleCatalogTable({
  rows,
  onEdit,
  onDetails,
  onDelete,
}: {
  rows: AnyRecord[];
  onEdit: (row: AnyRecord) => void;
  onDetails: (row: AnyRecord) => void;
  onDelete: (row: AnyRecord) => void;
}) {
  return <div className="table-wrap">
    <table className="role-catalog-table">
      <thead><tr><th>عنوان</th><th>نام فنی</th><th>سطح</th><th>وضعیت</th><th>مجوزها</th><th>عملیات</th></tr></thead>
      <tbody>{rows.map(row => {
        const id = Number(row.roleId ?? row.id);
        const title = String(row.displayName ?? row.roleName ?? row.name ?? "نقش بدون عنوان");
        return <tr key={id}>
          <td data-label="عنوان"><div className="role-catalog-name"><b>{title}</b></div></td>
          <td data-label="نام فنی"><code dir="ltr">{row.roleName || "—"}</code></td>
          <td data-label="سطح">{row.roleLevel ?? "—"}</td>
          <td data-label="وضعیت">{format(row.isActive, "boolean")}</td>
          <td data-label="مجوزها"><Link href={`/admin/permissions?roleId=${encodeURIComponent(String(id))}`} className="role-permissions-link" aria-label={`تنظیم دسترسی‌های ${title}`}><SlidersHorizontal size={16}/></Link></td>
          <td data-label="عملیات"><div className="catalog-actions">
            <button type="button" onClick={() => onEdit(row)} aria-label={`ویرایش نقش ${title}`}><Pencil size={17}/></button>
            <button type="button" onClick={() => onDetails(row)} aria-label={`جزئیات نقش ${title}`}><Eye size={17}/></button>
            <button type="button" className="delete" onClick={() => onDelete(row)} aria-label={`حذف نقش ${title}`}><Trash2 size={16}/></button>
          </div></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
function DiscountCampaignCards({
  rows,
  onEdit,
  onDetails,
  onDelete,
}: {
  rows: AnyRecord[];
  onEdit: (row: AnyRecord) => void;
  onDetails: (row: AnyRecord) => void;
  onDelete: (row: AnyRecord) => void;
}) {
  const today = Date.now();
  return (
    <div className="discount-campaigns">
      {rows.map((row) => {
        const ended = new Date(row.endDate).getTime() < today;
        const scheduled = new Date(row.startDate).getTime() > today;
        return (
          <article key={row.productDiscountId}>
            <header>
              <span className="discount-value">
                {Number(row.discountValue).toLocaleString("fa-IR")}
                {row.discountType === "Percentage" ? "٪" : ""}
                <small>
                  {row.discountType === "Percentage"
                    ? "تخفیف درصدی"
                    : row.discountType === "Amount"
                      ? "مبلغ ثابت"
                      : "نوع تخفیف نیاز به اصلاح دارد"}
                </small>
              </span>
              <span
                className={`badge ${!row.isActive || ended ? "muted" : "ok"}`}
              >
                {!row.isActive
                  ? "غیرفعال"
                  : ended
                    ? "پایان‌یافته"
                    : scheduled
                      ? "زمان‌بندی‌شده"
                      : "در حال اجرا"}
              </span>
            </header>
            <h3>{row.title}</h3>
            <p>{row.productName || "محصولی به این کمپین متصل نشده است."}</p>
            <dl>
              <div>
                <dt>شروع</dt>
                <dd>{format(row.startDate, "date")}</dd>
              </div>
              <div>
                <dt>پایان</dt>
                <dd>{format(row.endDate, "date")}</dd>
              </div>
            </dl>
            <footer>
              <button onClick={() => onEdit(row)}>
                <Pencil size={15} /> ویرایش
              </button>
              <button onClick={() => onDetails(row)}>
                <Eye size={15} /> جزئیات
              </button>
              <button
                onClick={() => onDelete(row)}
                aria-label={`حذف تخفیف ${row.title}`}
              >
                <Trash2 size={15} />
              </button>
            </footer>
          </article>
        );
      })}
    </div>
  );
}

function normalizeCategorySearch(value: string) {
  return value.trim().toLocaleLowerCase("fa").replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= "۰" ? 0x6f0 : 0x660)));
}

function ImageLibrary({
  rows,
  onEdit,
  onDetails,
  onDelete,
}: {
  rows: AnyRecord[];
  onEdit: (row: AnyRecord) => void;
  onDetails: (row: AnyRecord) => void;
  onDelete: (row: AnyRecord) => void;
}) {
  return (
    <div className="image-library">
      {rows.map((row, index) => (
        <article key={row.productImageId || index}>
          <button
            className="image-library-photo"
            onClick={() => onDetails(row)}
            aria-label={`نمایش تصویر ${row.title || row.productImageId}`}
          >
            <ProductThumbnail value={row.imageUrl} />
          </button>
          <div className="image-library-copy">
            <strong>{row.title || `تصویر ${row.productImageId}`}</strong>
            <small>
              محصول {row.productId} · ترتیب {row.displayOrder || 0}
            </small>
            {row.isMain && <span className="badge ok">تصویر اصلی</span>}
          </div>
          <button className="ghost" onClick={() => onEdit(row)}>
            <Pencil size={15} /> ویرایش تصویر
          </button>
          <button className="ghost image-delete" onClick={() => onDelete(row)} aria-label={`حذف تصویر ${row.title || row.productImageId}`}>
            <Trash2 size={15} aria-hidden="true" /> حذف تصویر
          </button>
        </article>
      ))}
    </div>
  );
}

function ProductCatalogTable({
  rows,
  columns,
  categories,
  categoryLoading,
  categoryError,
  onRetryCategories,
  vehicleOptions,
  vehicleLoading,
  onSaved,
  onEdit,
  onDetails,
  onDelete,
}: {
  rows: AnyRecord[];
  columns: ProductColumn[];
  categories: CategoryOption[];
  categoryLoading: boolean;
  categoryError: string;
  onRetryCategories: () => void;
  vehicleOptions: VehicleModelOption[];
  vehicleLoading: boolean;
  onSaved: () => void;
  onEdit: (row: AnyRecord) => void;
  onDetails: (row: AnyRecord) => void;
  onDelete: (row: AnyRecord) => void;
}) {
  const { show } = useToast();
  const [quickEditRow, setQuickEditRow] = useState<AnyRecord | null>(null);
  const quickEditDialogRef = useRef<HTMLElement>(null);
  const copyProductCode = async (event: MouseEvent<HTMLButtonElement>, value: unknown) => {
    event.stopPropagation();
    const productCode = String(value ?? '').trim();
    if (!productCode) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(productCode);
      show('کد قطعه کپی شد.');
    } catch {
      show('کپی کد انجام نشد؛ دسترسی کلیپ‌بورد مرورگر را بررسی کنید.', 'error');
    }
  };
  useEffect(() => {
    if (!quickEditRow) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    quickEditDialogRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setQuickEditRow(null);
        return;
      }
      if (event.key !== "Tab" || !quickEditDialogRef.current) return;
      const focusable = Array.from(quickEditDialogRef.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
      )).filter(element => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) { event.preventDefault(); quickEditDialogRef.current.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [quickEditRow]);
  return (
    <>
    <div className="table-wrap catalog-table-wrap">
      <table className="catalog-table">
        <thead>
          <tr>
            <th>محصول</th>
            <th hidden={!columns.includes("category")}>دسته‌بندی</th>
            <th hidden={!columns.includes("brand")}>برند</th>
            <th hidden={!columns.includes("vehicles")}>خودروهای سازگار</th>
            <th hidden={!columns.includes("price")}>قیمت پایه</th>
            <th hidden={!columns.includes("stock")}>موجودی</th>
            <th hidden={!columns.includes("status")}>وضعیت</th>
            <th>عملیات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={row.productId}>
            <tr className={catalogStyles.productRow}>
              <td className={catalogStyles.identity}>
                <div className="catalog-product">
                  <ProductThumbnail key={row.imageUrl} value={row.imageUrl} />
                  <span>
                    <button type="button" className={catalogStyles.productName} onClick={() => onDetails(row)}>
                      {row.productName || row.name}
                    </button>
                    <small className={catalogStyles.productCodeLine}>
                      {row.productCode ? <>
                        <bdi>{row.productCode}</bdi>
                        <button type="button" className={catalogStyles.copyCode} onClick={event => void copyProductCode(event, row.productCode)} aria-label={`کپی کد قطعه ${row.productCode}`} title="کپی کد قطعه"><Copy size={13}/></button>
                      </> : 'کد ثبت نشده'}
                    </small>
                  </span>
                </div>
              </td>
              <td hidden={!columns.includes("category")} data-label="دسته‌بندی">
                <span className="catalog-category">
                  {row.categoryName || "بدون دسته"}
                </span>
              </td>
              <td hidden={!columns.includes("brand")} data-label="برند">{row.brandName || "—"}</td>
              <td hidden={!columns.includes("vehicles")} data-label="خودروهای سازگار">
                <div className="catalog-vehicles">
                  {Array.isArray(row.vehicleModels) &&
                  row.vehicleModels.length ? (
                    row.vehicleModels.map(
                      (vehicle: AnyRecord, index: number) => (
                        <span key={index}>
                          {vehicle.vehicleModelName ||
                            vehicle.name ||
                            "مدل نامشخص"}
                        </span>
                      ),
                    )
                  ) : (
                    <small>ثبت نشده</small>
                  )}
                </div>
              </td>
              <td hidden={!columns.includes("price")} data-label="قیمت پایه">
                <div className="catalog-price">
                  <b>{Number(row.basePrice || 0).toLocaleString("fa-IR")}</b>
                  <small>ریال</small>
                </div>
              </td>
              <td hidden={!columns.includes("stock")} data-label="موجودی">
                <span
                  className={
                    Number(row.totalStock) > 0
                      ? "catalog-stock"
                      : "catalog-stock empty"
                  }
                >
                  {Number(row.totalStock || 0).toLocaleString("fa-IR")}
                </span>
              </td>
              <td hidden={!columns.includes("status")} data-label="وضعیت">{format(row.isActive, "boolean")}</td>
              <td className={catalogStyles.actions}>
                <div className="catalog-actions">
                  <button
                    onClick={() => setQuickEditRow((current) => Number(current?.productId) === Number(row.productId) ? null : row)}
                    aria-label={`ویرایش سریع ${row.productName}`}
                    title={Number(quickEditRow?.productId) === Number(row.productId) ? "بستن ویرایش سریع" : "ویرایش سریع دسته، خودرو و عکس"}
                    aria-expanded={Number(quickEditRow?.productId) === Number(row.productId)}
                  >
                    <SlidersHorizontal size={18} />
                  </button>
                  <button
                    onClick={() => onDetails(row)}
                    aria-label={`جزئیات ${row.productName}`}
                    title="جزئیات"
                  >
                    <Eye size={18} />
                  </button>
                  <button
                    onClick={() => onEdit(row)}
                    aria-label={`ویرایش ${row.productName}`}
                    title="ویرایش"
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    className="delete"
                    onClick={() => onDelete(row)}
                    aria-label={`حذف ${row.productName}`}
                    title="حذف"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </td>
            </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
    {quickEditRow && typeof document !== "undefined" && createPortal(
      <div className="modal-layer catalog-quick-modal-layer" onMouseDown={event => { if (event.target === event.currentTarget) setQuickEditRow(null); }}>
        <section ref={quickEditDialogRef} className="modal catalog-quick-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-quick-edit-title" tabIndex={-1}>
          <InlineProductQuickEditor
            row={quickEditRow}
            categories={categories}
            categoryLoading={categoryLoading}
            categoryError={categoryError}
            onRetryCategories={onRetryCategories}
            vehicleOptions={vehicleOptions}
            vehicleLoading={vehicleLoading}
            onCancel={() => setQuickEditRow(null)}
            onSaved={() => { setQuickEditRow(null); onSaved(); }}
          />
        </section>
      </div>,
      document.body,
    )}
    </>
  );
}

function InlineProductQuickEditor({
  row, categories, categoryLoading, categoryError, onRetryCategories,
  vehicleOptions, vehicleLoading, onCancel, onSaved,
}: {
  row: AnyRecord;
  categories: CategoryOption[];
  categoryLoading: boolean;
  categoryError: string;
  onRetryCategories: () => void;
  vehicleOptions: VehicleModelOption[];
  vehicleLoading: boolean;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { show } = useToast();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [record, setRecord] = useState<AnyRecord>({});
  const [categoryId, setCategoryId] = useState(Number(row.categoryId) || 0);
  const [vehicleIds, setVehicleIds] = useState<number[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setRecord({});
    api(`api/Product/${row.productId}`)
      .then((response) => {
        if (!active) return;
        const data = unwrapData(response) || {};
        setRecord(data);
        setCategoryId(Number(norm(data, "categoryId") ?? row.categoryId) || 0);
        const related = norm(data, "vehicleModels") ?? norm(data, "vehicleModelsDto") ?? norm(data, "VehicleModels") ?? [];
        setVehicleIds(Array.isArray(related) ? related.map((item: AnyRecord) => Number(norm(item, "vehicleModelId") ?? norm(item, "modelId"))).filter((id: number) => id > 0) : []);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "دریافت اطلاعات محصول ناموفق بود."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [row.productId, row.categoryId]);

  useEffect(() => {
    if (!image) { setPreview(""); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const save = async () => {
    if (!categoryId) { show("دسته‌بندی محصول را انتخاب کنید.", "error"); return; }
    setBusy(true); setError("");
    try {
      const body: AnyRecord = { ...record };
      // Some API builds serialize DTO properties in PascalCase. Remove that
      // collection first so the updated compatibility list is sent only once.
      delete body.VehicleModels;
      delete body.vehicleModels;
      Object.assign(body, {
        productId: Number(row.productId),
        categoryId,
        vehicleModels: vehicleIds.map((id) => {
          const option = vehicleOptions.find((item) => item.id === id);
          return { vehicleModelId: id, vehicleModelName: option?.name ?? "", vehicleMakeName: option?.makeName ?? "" };
        }),
      });
      await api(`api/Product/${row.productId}`, { method: "PUT", body });
      if (image) {
        const url = await uploadProductImage(image, row.productId);
        const existing = await fetchProductImages(row.productId);
        const isMain = existing.length === 0;
        await api("api/product-images/create", { method: "POST", body: {
          productId: Number(row.productId), imageUrl: url, title: image.name,
          altText: image.name, isMain, displayOrder: existing.length,
          imageType: isMain ? "Main" : "Gallery",
        }});
      }
      show("دسته‌بندی و خودروهای سازگار ذخیره شد.", "ok");
      onSaved();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "ذخیره تغییرات ناموفق بود.";
      setError(message); show(message, "error");
    } finally { setBusy(false); }
  };

  return <section className="catalog-inline-editor" aria-busy={loading || busy}>
    <header><div><b id="catalog-quick-edit-title">ویرایش سریع محصول</b><small>{row.productName || row.name} · کد {row.productCode || "—"}</small></div><button type="button" className="ghost" onClick={onCancel}>بستن <X size={15}/></button></header>
    {loading ? <p>در حال دریافت اطلاعات کامل محصول…</p> : error && !record.productId && !record.ProductId ? <div className="category-load-error">{error}</div> : <>
      <div className="catalog-inline-editor-grid">
        <CategorySelect value={categoryId} categories={categories} loading={categoryLoading} error={categoryError} onRetry={onRetryCategories} onChange={setCategoryId}/>
        <ProductVehicleModelPicker options={vehicleOptions} selected={vehicleIds} loading={vehicleLoading} onChange={setVehicleIds}/>
        <label className="catalog-inline-image"><span>افزودن تصویر محصول (اختیاری)</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setImage(event.target.files?.[0] ?? null)}/>{preview && <img src={preview} alt="پیش‌نمایش تصویر جدید"/>}{record.imageUrl && !preview && <small>تصویر فعلی: {String(record.imageUrl).split("/").pop()}</small>}</label>
      </div>
      {error && <div className="category-load-error">{error}</div>}
      <footer><button type="button" className="ghost" disabled={busy} onClick={onCancel}>انصراف</button><button type="button" className="primary" disabled={busy || loading} onClick={() => void save()}>{busy ? "در حال ذخیره…" : "ذخیره تغییرات"}</button></footer>
    </>}
  </section>;
}

function format(value: any, render?: string, imageAlt = "تصویر رکورد") {
  if (render === "feature-type") return featureTypeName(value);
  if (render === "large-image")
    return <ProductThumbnail key={String(value ?? "")} value={value} />;
  if (render === "image" && (value === null || value === undefined || value === ""))
    return <AdminImage src="" alt={imageAlt} fallbackLabel="تصویر ثبت نشده" />;
  if (value === null || value === undefined || value === "") return "—";
  if (render === "boolean")
    return value ? (
      <span className="badge ok">فعال</span>
    ) : (
      <span className="badge muted">غیرفعال</span>
    );
  if (render === "money")
    return Number.isFinite(Number(value))
      ? Number(value).toLocaleString("fa-IR")
      : "—";
  if (render === "count")
    return `${Number(value).toLocaleString("fa-IR")} مدل`;
  if (render === "duration-days")
    return `${(Number(value) / 24).toLocaleString("fa-IR", { maximumFractionDigits: 2 })} روز`;
  if (render === "date") {
    const date = new Date(value);
    return Number.isNaN(+date) ? String(value) : date.toLocaleString("fa-IR");
  }
  if (render === "status")
    return <span className="badge info">{String(value)}</span>;
  if (
    render === "image" ||
    (typeof value === "string" &&
      (/^https?:\/\//.test(value) || value.startsWith("/uploads/")) &&
      /(jpg|jpeg|png|webp|avif)(\?|$)/i.test(value))
  )
    return (
      <AdminImage
        className="thumb"
        src={resolveImageUrl(value)}
        alt={imageAlt}
        fallbackLabel="تصویر بارگذاری نشد"
      />
    );
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function ResourceDetailsPanel({
  record,
  config,
}: {
  record: AnyRecord;
  config: ResourceConfig;
}) {
  const fields = [
    ...config.columns.filter(
      (column) => !(config.key === "vehiclesModels" && column.key === "name"),
    ),
    ...(config.key === "vehiclesModels"
      ? [{ key: "compatibleProductCount", label: "قطعات سازگار" }]
      : []),
    ...config.fields
      .filter(
        (field) => !config.columns.some((column) => column.key === field.key),
      )
      .map((field) => ({
        key: field.key,
        label: field.label,
        render:
          config.key === "warehouses" && field.key === "preparationTimeHours"
            ? "duration-days"
            : field.type === "boolean"
            ? "boolean"
            : field.type === "image"
              ? "image"
              : undefined,
      })),
  ];
  return (
    <div className="resource-details">
      {config.key === "vehiclesModels" && (
        <div className="resource-vehicle-model-detail-image">
          <AdminImage
            loading="eager"
            src={resolveImageUrl(norm(record, "imageUrl"))}
            alt={`تصویر ${String(norm(record, "name") ?? "مدل خودرو")}`}
            fallbackLabel="تصویر خودرو ثبت نشده"
          />
        </div>
      )}
      <section className="resource-details-intro">
        <Box size={26} />
        <div>
          <h2>
            {norm(record, "name") || norm(record, "title") || config.singular}
          </h2>
          <p>{config.description}</p>
        </div>
      </section>
      <div className="resource-details-fields">
        {fields
          .filter((field) => !/password|token|salt/i.test(field.key))
          .map((field) => (
            <section key={field.key}>
              <small>{field.label}</small>
              <div>
                {format(
                  norm(record, field.key),
                  field.render,
                  String(
                    norm(record, "name") ??
                      norm(record, "productName") ??
                      norm(record, "title") ??
                      field.label,
                  ),
                )}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}

function initial(fields: FieldDef[]) {
  const values: AnyRecord = {};
  fields.forEach((field) => {
    values[field.key] =
      field.type === "boolean" ? field.key === "isActive" : "";
  });
  return values;
}

function flattenCategories(
  nodes: any[],
  parentFallback: number | null = null,
  output: CategoryOption[] = [],
  seen = new Set<number>(),
) {
  nodes.forEach((node) => {
    const id = Number(norm(node, "categoryId") ?? norm(node, "id"));
    if (!Number.isFinite(id) || id <= 0) return;
    const parentValue = norm(node, "parentCategoryId");
    const parentId =
      parentValue === null || parentValue === undefined || parentValue === 0
        ? parentFallback
        : Number(parentValue);
    if (!seen.has(id)) {
      seen.add(id);
      output.push({
        id,
        name: String(norm(node, "name") ?? norm(node, "title") ?? `دسته ${id}`),
        parentId: parentId || null,
        record: node,
      });
    }
    const children = norm(node, "subCategories") ?? norm(node, "children");
    if (Array.isArray(children)) flattenCategories(children, id, output, seen);
  });
  return output;
}

function orderedCategoryOptions(
  categories: CategoryOption[],
): DropdownOption[] {
  const result: DropdownOption[] = [];
  const visited = new Set<number>();
  const visit = (parentId: number | null, depth: number) => {
    categories
      .filter((category) => category.parentId === parentId)
      .forEach((category) => {
        if (visited.has(category.id)) return;
        visited.add(category.id);
        result.push({
          value: String(category.id),
          label: category.name,
          depth,
        });
        visit(category.id, depth + 1);
      });
  };
  visit(null, 0);
  categories
    .filter((category) => !visited.has(category.id))
    .forEach((category) =>
      result.push({ value: String(category.id), label: category.name }),
    );
  return result;
}

function CategorySelect({
  value,
  categories,
  loading,
  error,
  onRetry,
  onChange,
}: {
  value: any;
  categories: CategoryOption[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onChange: (value: number) => void;
}) {
  const selectedId = Number(value) || 0;
  const path: number[] = [];
  let current = categories.find((category) => category.id === selectedId);
  const seen = new Set<number>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current.id);
    current = categories.find((category) => category.id === current?.parentId);
  }
  const roots = categories.filter((category) => !category.parentId);
  if (loading)
    return (
      <label>
        <span>دسته‌بندی *</span>
        <select disabled>
          <option>در حال دریافت دسته‌ها...</option>
        </select>
      </label>
    );
  if (error)
    return (
      <div className="category-load-error">
        <span>دریافت دسته‌بندی‌ها ناموفق بود.</span>
        <button type="button" onClick={onRetry}>
          <RefreshCw size={13} /> تلاش دوباره
        </button>
      </div>
    );
  return (
    <div className="category-selects">
      <CatalogDropdown
        label="دسته اصلی *"
        value={String(path[0] || "")}
        options={roots.map((category) => ({
          value: String(category.id),
          label: category.name,
        }))}
        placeholder="انتخاب دسته اصلی"
        searchable
        onChange={(next) => onChange(Number(next) || 0)}
      />
      {path.map((parentId, level) => {
        const children = categories.filter(
          (category) => category.parentId === parentId,
        );
        return children.length ? (
          <CatalogDropdown
            key={parentId}
            label={"زیر‌دسته سطح " + (level + 1)}
            value={String(path[level + 1] || "")}
            options={[
              { value: String(parentId), label: "همین دسته" },
              ...children.map((category) => ({
                value: String(category.id),
                label: category.name,
              })),
            ]}
            placeholder="انتخاب زیر‌دسته"
            searchable
            onChange={(next) => onChange(Number(next) || parentId)}
          />
        ) : null;
      })}
    </div>
  );
}

function BrandSelect({
  value,
  brands,
  loading,
  error,
  onRetry,
  onChange,
}: {
  value: any;
  brands: BrandOption[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onChange: (value: number | null) => void;
}) {
  if (loading)
    return (
      <label>
        <span>برند</span>
        <select disabled>
          <option>در حال دریافت برندها...</option>
        </select>
      </label>
    );
  if (error)
    return (
      <div className="category-load-error">
        <span>دریافت برندها ناموفق بود.</span>
        <button type="button" onClick={onRetry}>
          <RefreshCw size={13} /> تلاش دوباره
        </button>
      </div>
    );
  return (
    <CatalogDropdown
      label="برند (اختیاری)"
      value={String(value || "")}
      options={[
        { value: "", label: "بدون برند" },
        ...brands.map((brand) => ({
          value: String(brand.id),
          label: brand.name,
        })),
      ]}
      placeholder="انتخاب برند"
      searchable
      onChange={(next) => onChange(Number(next) || null)}
    />
  );
}

function Field({
  f,
  value,
  preview,
  file,
  onChange,
  onFileChange,
}: {
  f: FieldDef;
  value: any;
  preview?: string;
  file?: File;
  onChange: (value: any) => void;
  onFileChange: (file?: File) => void;
}) {
  const fieldHint = (() => {
    if (f.key === "password")
      return "حداقل ۸ نویسه؛ فقط حروف انگلیسی و عدد.";
    if (f.key === "productCode")
      return "یک کد یکتا و قابل جست‌وجو برای محصول وارد کنید.";
    if (f.key === "basePrice" && value !== "" && value !== null) {
      const amount = Number(value);
      if (Number.isFinite(amount))
        return `${amount.toLocaleString("fa-IR")} ریال · حدود ${Math.round(amount / 10).toLocaleString("fa-IR")} تومان`;
    }
    if (f.key === "weight") return "وزن کالا را بر حسب گرم وارد کنید.";
    if (f.key === "maxPurchaseQuantity")
      return "برای برداشتن محدودیت، این فیلد را خالی بگذارید.";
    if (f.key === "supplierId")
      return "اختیاری؛ شناسه تأمین‌کننده مرتبط با این کالا.";
    if (f.key === "discountValue" && f.label.includes("درصد"))
      return "عدد درصد را از ۰ تا ۱۰۰ وارد کنید؛ مثلاً ۱۵ یعنی ۱۵٪.";
    if (f.key === "discountValue" && f.label.includes("ریال"))
      return "مبلغ ثابت را به ریال وارد کنید؛ محاسبهٔ تخفیف در بک‌اند با قیمت‌های ریالی انجام می‌شود.";
    if (f.key === "minimumPurchaseAmount")
      return "حداقل مبلغ سبد برای اعمال این تخفیف را به ریال وارد کنید.";
    return "";
  })();
  if (f.type === "boolean")
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={!!value}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          {f.label}
          {f.required && " *"}
        </span>
      </label>
    );
  if (f.type === "image")
    return (
      <div className="upload-control">
        <span>
          {f.label}
          {f.required && " *"}
        </span>
        <div className="upload-field">
          <div className="upload-preview">
            {preview || value ? (
              <AdminImage
                loading="lazy"
                src={preview || resolveImageUrl(value)}
                alt="پیش‌نمایش تصویر"
              />
            ) : (
              <FileImage size={28} />
            )}
          </div>
          <div className="upload-copy">
            <input
              id={`upload-${f.key}`}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                onFileChange(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <label htmlFor={`upload-${f.key}`} className="upload-button">
              <ImagePlus size={16} /> {file ? "تغییر تصویر" : "انتخاب تصویر"}
            </label>
            <small>
              {file
                ? file.name
                : value
                  ? "تصویر فعلی ثبت شده؛ برای جایگزینی فایل جدید انتخاب کنید."
                : "JPEG، PNG یا WebP · حداکثر ۵ مگابایت"}
            </small>
            {file && (
              <button
                type="button"
                className="remove-upload"
                onClick={() => onFileChange(undefined)}
              >
                <X size={14} /> لغو انتخاب
              </button>
            )}
          </div>
        </div>
      </div>
    );
  if (f.type === "textarea" || f.type === "json")
    return (
      <label className={`span-2 product-editor-input product-editor-input-${f.key}`}>
        <span>
          {f.label}
          {f.required && " *"}
        </span>
        <textarea
          rows={f.key === "fullDescription" ? 6 : f.type === "json" ? 7 : 3}
          placeholder={f.placeholder}
          value={value ?? ""}
          readOnly={f.readOnly}
          onChange={(event) => onChange(event.target.value)}
        />
        {f.key === "shortDescription" && (
          <small className="product-editor-field-help">
            توضیح کوتاه برای کارت و ابتدای صفحه محصول · {String(value ?? "").length.toLocaleString("fa-IR")} کاراکتر
          </small>
        )}
        {f.key === "fullDescription" && (
          <small className="product-editor-field-help">
            کاربرد، مزایا، نکات نصب و خودروهای مناسب را کامل بنویسید · {String(value ?? "").length.toLocaleString("fa-IR")} کاراکتر
          </small>
        )}
      </label>
    );
  const inputType =
    f.type === "decimal" || f.type === "number"
      ? "number"
      : f.type === "datetime"
        ? "datetime-local"
        : f.type === "date"
          ? "date"
          : f.type || "text";
  return (
    <label className={`product-editor-input product-editor-input-${f.key}`}>
      <span>
        {f.label}
        {f.required && " *"}
      </span>
      <input
        type={inputType}
        minLength={f.key === "password" || f.key === "confirmPassword" ? 8 : undefined}
        maxLength={f.key === "password" || f.key === "confirmPassword" ? 1024 : undefined}
        autoComplete={
          f.type === "password"
            ? "new-password"
            : f.key === "userName"
              ? "off"
              : undefined
        }
        step={f.type === "decimal" ? "any" : undefined}
        placeholder={f.placeholder}
        value={value ?? ""}
        readOnly={f.readOnly}
        onChange={(event) => {
          let next: any = event.target.value;
          if ((f.type === "number" || f.type === "decimal") && next !== "")
            next = Number(next);
          onChange(next);
        }}
      />
      {fieldHint && (
        <small className="product-editor-field-help">{fieldHint}</small>
      )}
    </label>
  );
}

export function ResourceManager({ config, onAssignBrand, scopeProductId }: {
  config: ResourceConfig;
  onAssignBrand?: (brand: { brandId: number; name: string }) => void;
  scopeProductId?: number;
}) {
  const searchParams = useSearchParams();
  const requestedVehicleMakeId = searchParams.get("vehicleMakeId") ?? "";
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<AnyRecord[]>([]);
  const [raw, setRaw] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [userSegment, setUserSegment] = useState<"all" | "admins" | "active" | "inactive">("all");
  const [userSort, setUserSort] = useState<"newest" | "name" | "last-login">("newest");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [roleSort, setRoleSort] = useState<"asc" | "desc">("asc");
  const [roleStatusFilter, setRoleStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [roleFilterOpen, setRoleFilterOpen] = useState(false);
  const isProduct = config.key === "products";
  const isUser = config.key === "users";
  const isRoleCatalog = config.key === "roles";
  const isCategory = config.key === "categories";
  const isBrand = config.key === "brands";
  const isVehicleMake = config.key === "vehiclesMakes";
  const isVehicleModel = config.key === "vehiclesModels";
  const isVehicleCatalog = isVehicleMake || isVehicleModel;
  const isWarehouse = config.key === "warehouses";
  const isFeature = config.key === "features";
  const isCategoryFeature = config.key === "categoryFeatures";
  const isFeatureOptions = config.key === "featureOptions";
  const isFeatureList = isFeature || isCategoryFeature || isFeatureOptions;
  const isTag = config.key === "tags";
  const isScopedSku = config.key === "skus" && Boolean(scopeProductId);
  const isScopedMedia = Boolean(scopeProductId) && config.key === "media";
  const isOrderStatus = config.key === "orderStatuses";
  const isDiscount = config.key === "productDiscounts";
  const isBundle = config.key === "bundles";
  const isShippingMethod = config.key === "shippingMethods";
  const isPaymentMethod = config.key === "paymentMethods";
  const isFlatReference = isBrand || isFeatureList || isTag || isScopedSku || isOrderStatus;
  const isReferenceList = isCategory || isFlatReference;
  const isCatalogList = isProduct || isReferenceList || isVehicleCatalog;
  const [referenceFilter, setReferenceFilter] = useState("");
  const [vehicleMakeFilter, setVehicleMakeFilter] = useState(requestedVehicleMakeId);
  // The Figma default table keeps the primary scan columns visible; vehicle
  // compatibility remains available from the column picker when needed.
  const [catalogColumns, setCatalogColumns] = useState<ProductColumn[]>(() =>
    productColumns.map(([key]) => key).filter((key) => key !== "vehicles"),
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => isReferenceList || isVehicleCatalog ? 10 : Number(config.list.defaultQuery?.pageSize || 25));
  const [productFilters, setProductFilters] = useState({
    brandId: "",
    categoryId: "",
    stock: "",
    sortBy: "newest",
  });
  const [categoryBrowsePath, setCategoryBrowsePath] = useState<number[]>([]);
  const [categoryFilters, setCategoryFilters] = useState<{ active: CategoryStatus; sortBy: CategorySort }>({ active: "", sortBy: "order" });
  const [vehicleModelOptions, setVehicleModelOptions] = useState<
    VehicleModelOption[]
  >([]);
  const [vehicleModelIds, setVehicleModelIds] = useState<number[]>([]);
  const [vehicleModelsLoading, setVehicleModelsLoading] = useState(false);
  const [modal, setModal] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const [activeProductTab, setActiveProductTab] =
    useState<ProductEditorTab>("details");
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState<AnyRecord>(() => initial(config.fields));
  const [formValidationError, setFormValidationError] = useState("");
  const [files, setFiles] = useState<FileMap>({});
  const [previews, setPreviews] = useState<PreviewMap>({});
  const [vehicleMakeLoading, setVehicleMakeLoading] = useState(false);
  const [vehicleMakeError, setVehicleMakeError] = useState(false);
  const [vehicleMakeRetry, setVehicleMakeRetry] = useState(0);
  const [vehicleMakeOptions, setVehicleMakeOptions] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    if (config.key !== "vehiclesModels") return;
    let current = true;
    setVehicleMakeLoading(true);
    setVehicleMakeError(false);
    api("api/admin/catalog-settings/vehicle-makes").then(response => {
      if (current) setVehicleMakeOptions(unwrapList(response).map(row => ({
        value: String(norm(row, "vehicleMakeId")),
        label: String(norm(row, "name")),
      })));
    }).catch(() => {
      if (current) setVehicleMakeError(true);
    }).finally(() => { if (current) setVehicleMakeLoading(false); });
    return () => { current = false; };
  }, [config.key, vehicleMakeRetry]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categoryError, setCategoryError] = useState("");
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [brandLoading, setBrandLoading] = useState(false);
  const [brandError, setBrandError] = useState("");
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [supplierError, setSupplierError] = useState("");
  const [features, setFeatures] = useState<FeatureOption[]>([]);
  const [featureLoading, setFeatureLoading] = useState(false);
  const [featureError, setFeatureError] = useState("");
  const [featureOptionRows, setFeatureOptionRows] = useState<AnyRecord[]>([]);
  const [skuOptions, setSkuOptions] = useState<DropdownOption[]>([]);
  const [skuOptionsLoading, setSkuOptionsLoading] = useState(false);
  const [roles, setRoles] = useState<AnyRecord[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const deleteRequestsRef = useRef(new Set<string>());
  const [selected, setSelected] = useState<AnyRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequestId = useRef(0);
  const closeDetails = () => {
    detailRequestId.current += 1;
    setSelected(null);
    setDetailLoading(false);
  };
  const [detailError, setDetailError] = useState("");
  const [productImages, setProductImages] = useState<AnyRecord[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imagesError, setImagesError] = useState("");
  const [galleryDirty, setGalleryDirty] = useState(false);
  const formBaselineRef = useRef("");
  const editRequestId = useRef(0);
  useEffect(() => () => { editRequestId.current++; }, []);
  const currentEditorSignature = useMemo(
    () => editorStateSignature(form, vehicleModelIds, files),
    [form, vehicleModelIds, files],
  );
  const hasUnsavedChanges =
    modal &&
    (galleryDirty || (Boolean(formBaselineRef.current) && currentEditorSignature !== formBaselineRef.current));
  useAdminUnsavedChanges(`resource-${config.key}`, Boolean(hasUnsavedChanges), `فرم ${config.title}`);

  const loadCategories = useCallback(async () => {
    setCategoryLoading(true);
    setCategoryError("");
    try {
      const response = await api("api/Category/options", { query: isCategory ? { includeProductCounts: true } : undefined });
      setCategories(flattenCategories(unwrapList(response)));
    } catch (cause) {
      setCategoryError(
        cause instanceof Error ? cause.message : "خطا در دریافت دسته‌بندی‌ها",
      );
    } finally {
      setCategoryLoading(false);
    }
  }, [isCategory]);
  const loadReferenceCatalog = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const pageSize = 500;
      const path = isCategoryFeature ? "api/CategoryFeature/summary"
        : isScopedSku ? `api/admin/product-skus/manage-by-product/${scopeProductId}` : config.list.path;
      const response = await api(path, { query: isBrand ? { page: 1, pageSize } : undefined, signal });
      const entries = unwrapList(response);
      const pages = isBrand ? responsePageCount(response, pageSize) : 1;
      for (let page = 2; page <= pages; page++) {
        const next = await api(path, { query: { page, pageSize }, signal });
        entries.push(...unwrapList(next));
      }
      if (!signal?.aborted) setRows(entries);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "دریافت فهرست ناموفق بود.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [config.list.path, isBrand, isCategoryFeature, isScopedSku, scopeProductId]);
  useEffect(() => {
    if (!isFlatReference) return;
    const controller = new AbortController();
    void loadReferenceCatalog(controller.signal);
    return () => controller.abort();
  }, [isFlatReference, loadReferenceCatalog]);
  const serverPaged = config.list.defaultQuery?.page !== undefined;
  const requestPage = serverPaged ? page : 1;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (isCategory) { await loadCategories(); return; }
      if (isFlatReference) { await loadReferenceCatalog(signal); return; }
      setLoading(true);
      setError("");
      try {
        const params: AnyRecord = { ...(config.list.defaultQuery || {}) };
        if ("page" in params) {
          params.page = requestPage;
          params.pageSize = pageSize;
        }
        let searchPath =
          query.trim() && config.key === "products"
            ? "api/Product/search"
            : query.trim() && config.key === "categories"
              ? "api/Category/search"
              : config.list.path;
        if (config.key === "products") {
          searchPath = "api/Product/admin-catalog";
          params.sortBy = productFilters.sortBy;
          params.catalogView = productFilters.stock || "all";
          if (productFilters.brandId) params.brandId = Number(productFilters.brandId);
          if (productFilters.categoryId) params.categoryId = Number(productFilters.categoryId);
        }
        if (
          query.trim() &&
          (config.key === "products" || searchPath !== config.list.path ||
            config.list.path.startsWith("api/admin/catalog-settings/"))
        )
          params.keyword = query.trim();
        const response = await api(searchPath, { query: params, signal });
        if (signal?.aborted) return;
        setRaw(response);
        setRows(unwrapList(response));
      } catch (cause) {
        if (!signal?.aborted)
          setError(
            cause instanceof Error ? cause.message : "خطا در دریافت اطلاعات",
          );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [config, isCategory, isFlatReference, loadCategories, loadReferenceCatalog, requestPage, pageSize, query, productFilters],
  );

  useEffect(() => {
    if (isReferenceList) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => void load(controller.signal),
      query ? 350 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isReferenceList, load, query]);
  useEffect(() => {
    setPage(1);
  }, [query]);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== "/" ||
        modal ||
        target?.matches("input, textarea, select, [contenteditable=true]")
      ) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [modal]);
  useEffect(() => {
    setModal(false);
    setSelected(null);
    setEditing(null);
    setPage(1);
    setPageSize(isReferenceList || isVehicleCatalog ? 10 : Number(config.list.defaultQuery?.pageSize || 25));
    setQuery("");
    setProductFilters({
      brandId: "",
      categoryId: "",
      stock: "",
      sortBy: "newest",
    });
    setCategoryBrowsePath([]);
    setCategoryFilters({ active: "", sortBy: "order" });
    setReferenceFilter("");
    setForm(initial(config.fields));
    setProductImages([]);
    setImagesError("");
  }, [config.key]);
  useEffect(() => {
    if (!modal && !selected) return;
    const activeDialog = modal ? modalRef.current : drawerRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "contain";
    const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const firstFocusable = activeDialog?.querySelector<HTMLElement>(focusableSelector);
    firstFocusable?.focus();
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !activeDialog) return;
      const focusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(focusableSelector))
        .filter((element) => element.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !activeDialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !activeDialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !modal) {
        setSelected(null);
      }
    };
    document.addEventListener("keydown", onTab);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onTab);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [modal, Boolean(selected)]);
  const loadBrands = useCallback(async () => {
    setBrandLoading(true);
    setBrandError("");
    try {
      const response = await api("api/brands/get-all");
      const list = unwrapList(response).length
        ? unwrapList(response)
        : Array.isArray(response?.Data)
          ? response.Data
          : Array.isArray(response?.Result)
            ? response.Result
            : [];
      setBrands(
        list
          .map((brand: AnyRecord) => ({
            id: Number(norm(brand, "brandId") ?? norm(brand, "id")),
            name: String(
              norm(brand, "name") ?? norm(brand, "title") ?? "برند بدون نام",
            ),
          }))
          .filter((brand: BrandOption) => brand.id > 0),
      );
    } catch (cause) {
      setBrandError(
        cause instanceof Error ? cause.message : "خطا در دریافت برندها",
      );
    } finally {
      setBrandLoading(false);
    }
  }, []);
  const loadSuppliers = useCallback(async () => {
    setSupplierLoading(true);
    setSupplierError("");
    try {
      const response = await api("api/Product/supplier-options");
      setSuppliers(unwrapList(response).map((supplier: AnyRecord) => ({
        id: Number(norm(supplier, "supplierId")),
        name: String(norm(supplier, "name") ?? "").trim(),
      })).filter((supplier: SupplierOption) => supplier.id > 0 && supplier.name));
    } catch (cause) {
      setSupplierError(cause instanceof Error ? cause.message : "دریافت تأمین‌کننده‌ها ناموفق بود.");
      setSuppliers([]);
    } finally {
      setSupplierLoading(false);
    }
  }, []);
  const loadFeatures = useCallback(async () => {
    setFeatureLoading(true);
    setFeatureError("");
    try {
      const response = await api("api/FeatureDefinition");
      setFeatures(
        unwrapList(response)
          .map((item: AnyRecord) => ({
            id: Number(norm(item, "featureDefinitionId")),
            name: String(norm(item, "name") ?? ""),
            dataType: String(norm(item, "dataType") ?? ""),
          }))
          .filter((item: FeatureOption) => item.id > 0),
      );
    } catch (cause) {
      setFeatureError(
        cause instanceof Error ? cause.message : "خطا در دریافت ویژگی‌ها",
      );
    } finally {
      setFeatureLoading(false);
    }
  }, []);
  useEffect(() => {
    if (config.key !== "featureValues") return;
    let active = true;
    api("api/FeatureOption")
      .then((response) => { if (active) setFeatureOptionRows(unwrapList(response)); })
      .catch((cause) => { if (active) show(cause instanceof Error ? cause.message : "دریافت گزینه‌های ویژگی ناموفق بود.", "error"); });
    return () => { active = false; };
  }, [config.key, show]);
  useEffect(() => {
    if (!(["warranties", "media"].includes(config.key))) return;
    const productId = Number(form.productId);
    if (productId <= 0) { setSkuOptions([]); return; }
    let active = true;
    setSkuOptionsLoading(true);
    api(`api/admin/product-skus/get-by-product/${productId}`)
      .then((response) => {
        if (!active) return;
        setSkuOptions(unwrapList(response).map((row: AnyRecord) => ({
          value: String(norm(row, "id") ?? norm(row, "productSKUId") ?? ""),
          label: `${String(norm(row, "skuCode") ?? norm(row, "code") ?? norm(row, "skuName") ?? "SKU")} · ${String(norm(row, "id") ?? norm(row, "productSKUId") ?? "")}`,
        })).filter((option: DropdownOption) => option.value));
      })
      .catch((cause) => { if (active) { setSkuOptions([]); show(cause instanceof Error ? cause.message : "دریافت SKUهای محصول ناموفق بود.", "error"); } })
      .finally(() => { if (active) setSkuOptionsLoading(false); });
    return () => { active = false; };
  }, [config.key, form.productId, show]);
  const loadRoles = useCallback(async () => {
    setRolesLoading(true);
    try {
      setRoles(unwrapList(await api("api/Roles/GetAll")));
    } catch (cause) {
      show(
        cause instanceof Error ? cause.message : "دریافت نقش‌ها ناموفق بود.",
        "error",
      );
    } finally {
      setRolesLoading(false);
    } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const refreshProductImages = useCallback(
    async (productId: string | number) => {
      setImagesLoading(true);
      setImagesError("");
      try {
        const images = await fetchProductImages(productId);
        setProductImages(images);
        return images;
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : "دریافت تصاویر محصول ناموفق بود.";
        setImagesError(message);
        throw cause;
      } finally {
        setImagesLoading(false);
      }
    },
    [],
  );
  useEffect(() => {
    if (
      config.key === "products" ||
      config.key === "categories" ||
      config.key === "categoryFeatures"
    )
      void loadCategories();
  }, [config.key, loadCategories]);
  useEffect(() => {
    if (config.key === "products") void loadBrands();
  }, [config.key, loadBrands]);
  useEffect(() => {
    if (config.key === "products") void loadSuppliers();
  }, [config.key, loadSuppliers]);
  useEffect(() => {
    if (config.key !== "products") return;
    let active = true;
    setVehicleModelsLoading(true);
    // GetModelsAsync maps VehicleModel.VehicleModelId to ModelId in the
    // legacy VehicleGenerationDto. This endpoint includes every model, even
    // models without trims; trims/details would silently omit those models.
    api("api/vehicles/models")
      .then((response) => {
        if (!active) return;
        const byModelId = new Map<number, VehicleModelOption>();
        for (const item of unwrapList(response)) {
          const id = Number(norm(item, "modelId"));
          const name = String(norm(item, "name") ?? "").trim();
          if (id > 0 && name && !byModelId.has(id))
            byModelId.set(id, {
              id,
              name,
              makeName: String(norm(item, "makeName") ?? "").trim(),
            });
        }
        setVehicleModelOptions([...byModelId.values()]);
      })
      .catch((cause) => {
        if (active) {
          setVehicleModelOptions([]);
          show(
            cause instanceof Error
              ? `دریافت مدل‌های خودروی قابل اتصال به محصول ناموفق بود: ${cause.message}`
              : "دریافت مدل‌های خودروی قابل اتصال به محصول ناموفق بود.",
            "error",
          );
        }
      })
      .finally(() => {
        if (active) setVehicleModelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [config.key, show]);
  useEffect(() => {
    if (config.key === "featureOptions" || config.key === "categoryFeatures" || config.key === "featureValues")
      void loadFeatures();
  }, [config.key, loadFeatures]);
  useEffect(() => {
    if (config.key === "users") void loadRoles();
  }, [config.key, loadRoles]);

  const idOf = (row: AnyRecord) => norm(row, config.idKey) ?? norm(row, "id");
  const wouldCycle = (candidateId: number, categoryId: number) => {
    let cursor = categories.find((category) => category.id === candidateId);
    const visited = new Set<number>();
    while (cursor && !visited.has(cursor.id)) {
      if (cursor.id === categoryId) return true;
      visited.add(cursor.id);
      cursor = categories.find((category) => category.id === cursor?.parentId);
    }
    return false;
  };
  const clearFiles = () => {
    Object.values(previews).forEach((url) => {
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
    });
    setFiles({});
    setPreviews({});
    setGalleryDirty(false);
  };
  const closeModal = async (force = false) => {
    if (busy && !force) return;
    if (
      !force &&
      hasUnsavedChanges &&
      !(await confirm({ title: "تغییرات ذخیره‌نشده", message: "تغییرات ذخیره نشده‌اند. پنجره بدون ذخیره بسته شود؟", confirmLabel: "بستن بدون ذخیره", danger: true }))
    )
      return;
    setModal(false);
    clearFiles();
    formBaselineRef.current = "";
  };
  const selectableFeatures = isFeatureOptions
    ? features.filter(feature => ["select", "multiselect", "enum"].includes(feature.dataType.toLowerCase()))
    : [];
  const optionFeature = selectableFeatures.find(feature => String(feature.id) === referenceFilter) ?? selectableFeatures[0];
  const optionFeatureId = optionFeature?.id;

  const openCreate = () => {
    setFormValidationError("");
    editRequestId.current++;
    setBusy(false);
    setEditing(null);
    setActiveProductTab("details");
    setVehicleModelIds([]);
    const nextForm = {
      ...initial(config.fields),
      ...(config.key === "users" ? { roleName: "User" } : {}),
      ...(config.key === "warehouses" ? { preparationTimeHours: 24, priority: 1, isActive: true } : {}),
      ...(isCategory ? { parentCategoryId: categoryBrowsePath.at(-1) ?? "", displayOrder: 0 } : {}),
      ...(isFeature ? { dataType: "Text" } : {}),
      ...(isDiscount ? { discountType: "Percentage", isActive: true } : {}),
      ...(isBundle ? { items: [], isActive: true } : {}),
      ...(isFeatureOptions ? { featureId: optionFeatureId ?? 0 } : {}),
      ...((isScopedSku || isScopedMedia) ? { productId: scopeProductId, isActive: true } : {}),
      ...(config.key === "images"
        ? { imageType: "Gallery", displayOrder: 1 }
        : {}),
      ...(config.key === "media"
        ? { mediaType: "Image", isActive: true, ...(isScopedMedia ? { mediaScope: "product" } : {}) }
        : {}),
      ...(config.key === "videos"
        ? { displayType: "Gallery", isActive: true, displayOrder: 1 }
        : {}),
    };
    setForm(nextForm);
    setProductImages([]);
    setImagesError("");
    clearFiles();
    formBaselineRef.current = editorStateSignature(nextForm, [], {});
    setModal(true);
  };
  const openEdit = async (row: AnyRecord) => {
    setFormValidationError("");
    const requestId = ++editRequestId.current;
    setBusy(true);
    try {
      const detailRequest = config.get
        ? api(fillPath(config.get.path, { id: idOf(row) }))
        : Promise.resolve(row);
      const imageRequest =
        config.key === "products"
          ? api(`api/product-images/get-by-product/${idOf(row)}`).catch(
              () => null,
            )
          : Promise.resolve(null);
      const [detailResponse, imageResponse] = await Promise.all([
        detailRequest,
        imageRequest,
      ]);
      if (requestId !== editRequestId.current) return;
      const detail = unwrapData(detailResponse);
      let record: AnyRecord =
        detail && typeof detail === "object" && !Array.isArray(detail)
          ? { ...row, ...detail }
          : row;
      if (config.key === "products") {
        const fetchedImages = imageResponse
          ? unwrapList(unwrapData(imageResponse))
          : [];
        const existingImages = productImageList(record);
        const images = fetchedImages.length ? fetchedImages : existingImages;
        const mainImage =
          images.find((image: AnyRecord) =>
            Boolean(norm(image, "isMain") ?? norm(image, "isPrimary")),
          ) ?? images[0];
        record = {
          ...record,
          images,
          imageUrl:
            norm(mainImage, "imageUrl") || norm(record, "imageUrl") || "",
        };
        setProductImages(images);
        setImagesError("");
      } else {
        setProductImages([]);
        setImagesError("");
      }
      setEditing(record);
      setActiveProductTab("details");
      const values: AnyRecord = {};
      config.fields.forEach((field) => {
        values[field.key] =
          norm(record, field.key) ?? (field.type === "boolean" ? false : "");
      });
      if (isScopedMedia) {
        values.productId = scopeProductId;
        values.mediaScope = Number(values.skuId) > 0 ? "sku" : "product";
      }
      if (isBundle) {
        const items = unwrapList(norm(record, "items")).map((item: AnyRecord) => ({
          productId: Number(norm(item, "productId")), productSkuId: norm(item, "productSkuId") ?? null,
          quantity: Number(norm(item, "quantity")), productName: norm(item, "productName"),
        })) as BundleLine[];
        const merged: BundleLine[] = [];
        for (const item of items) {
          const existing = merged.find(row => row.productId === item.productId && row.productSkuId === item.productSkuId);
          if (existing) existing.quantity += item.quantity;
          else merged.push(item);
        }
        values.items = merged;
      }
      if (config.key === "productDiscounts") {
        const ids = norm(record, "productIds");
        values.productIds = Array.isArray(ids) && ids.length
          ? ids.map(Number).filter((id: number) => id > 0)
          : Number(norm(record, "productId")) > 0 ? [Number(norm(record, "productId"))] : [];
        values.productId = values.productIds[0] ?? 0;
      }
      if (config.key === "products")
        setVehicleModelIds(
          (Array.isArray(norm(record, "vehicleModels"))
            ? norm(record, "vehicleModels")
            : []
          )
            .map((item: AnyRecord) =>
              Number(norm(item, "vehicleModelId") ?? norm(item, "modelId")),
            )
            .filter((id: number) => id > 0),
        );
      if (config.key === "users") {
        values.password = "";
        values.confirmPassword = "";
        const ids = norm(record, "roleIds");
        const assignedId = Array.isArray(ids) ? ids[0] : undefined;
        const assignedRole = roles.find((role) => String(norm(role, "roleId") ?? norm(role, "id")) === String(assignedId ?? ""))
          ?? roles.find((role) => String(norm(role, "roleName") ?? norm(role, "name")) === String(norm(record, "roleName") ?? ""));
        values.roleName = assignedRole ? String(norm(assignedRole, "roleId") ?? norm(assignedRole, "id")) : "";
      }
      clearFiles();
      setForm(values);
      formBaselineRef.current = editorStateSignature(
        values,
        config.key === "products"
          ? (Array.isArray(norm(record, "vehicleModels"))
              ? norm(record, "vehicleModels")
              : [])
              .map((item: AnyRecord) =>
                Number(norm(item, "vehicleModelId") ?? norm(item, "modelId")),
              )
              .filter((id: number) => id > 0)
          : [],
        {},
      );
      setModal(true);
    } catch (cause) {
      if (requestId !== editRequestId.current) return;
      show(
        cause instanceof Error
          ? cause.message
          : "دریافت جزئیات برای ویرایش ناموفق بود.",
        "error",
      );
    } finally {
      if (requestId === editRequestId.current) setBusy(false);
    }
  };
  const openDetails = async (row: AnyRecord) => {
    const requestId = ++detailRequestId.current;
    setSelected(row);
    setDetailError("");
    if (config.key !== "products") return;
    setDetailLoading(true);
    try {
      const productId = idOf(row);
      const [detailResult, imagesResult, inventoryResult, priceResult] =
        await Promise.allSettled([
          api(
            fillPath(config.get?.path ?? "api/Product/{id}", { id: productId }),
          ).then((result) => {
            if (detailRequestId.current === requestId) {
              const detail = unwrapData(result);
              if (
                detail &&
                typeof detail === "object" &&
                !Array.isArray(detail)
              )
                setSelected((current) =>
                  current ? { ...current, ...detail } : null,
                );
            }
            return result;
          }),
          api(`api/product-images/get-by-product/${productId}`),
          api(`api/ProductInventory/getByProduct/${productId}`),
          api(`api/ProductPricing/${productId}/effective-price`),
        ]);
      if (detailRequestId.current !== requestId) return;
      const detail =
        detailResult.status === "fulfilled"
          ? unwrapData(detailResult.value)
          : row;
      const images =
        imagesResult.status === "fulfilled"
          ? unwrapList(unwrapData(imagesResult.value))
          : [];
      const warehouseInventory =
        inventoryResult.status === "fulfilled"
          ? unwrapList(unwrapData(inventoryResult.value))
          : [];
      const effectivePriceRial =
        priceResult.status === "fulfilled"
          ? unwrapData(priceResult.value)
          : undefined;
      const record: AnyRecord =
        detail && typeof detail === "object" && !Array.isArray(detail)
          ? { ...row, ...detail }
          : row;
      const mergedImages = images.length ? images : productImageList(record);
      const mainImage =
        mergedImages.find((image: AnyRecord) =>
          Boolean(norm(image, "isMain") ?? norm(image, "isPrimary")),
        ) ?? mergedImages[0];
      setSelected({
        ...record,
        images: mergedImages,
        imageUrl: norm(mainImage, "imageUrl") || norm(record, "imageUrl") || "",
        resolvedFeatureValues:
          norm(record, "featureValues") ?? norm(record, "features") ?? [],
        warehouseInventory,
        inventoryError: inventoryResult.status === "rejected",
        effectivePriceRial,
      });
      if (
        detailResult.status === "rejected" &&
        imagesResult.status === "rejected"
      ) {
        setDetailError(
          "جزئیات و تصاویر از سرور دریافت نشد؛ اطلاعات پایهٔ فهرست نمایش داده شده است.",
        );
      } else if (imagesResult.status === "rejected") {
        setDetailError(
          "گالری تصویر از سرور دریافت نشد؛ تصویر ثبت‌شده در اطلاعات محصول نمایش داده می‌شود.",
        );
      } else if (inventoryResult.status === "rejected") {
        setDetailError(
          "موجودی انبار از سرور دریافت نشد؛ مقدار موجودی نمایش داده‌شده قابل تأیید نیست.",
        );
      }
      const unavailableSections = [
        detailResult.status === "rejected" ? "جزئیات کامل محصول" : "",
        imagesResult.status === "rejected" ? "گالری تصاویر" : "",
        inventoryResult.status === "rejected" ? "موجودی انبار" : "",
        priceResult.status === "rejected" ? "قیمت مؤثر" : "",
      ].filter(Boolean);
      setDetailError(
        unavailableSections.length
          ? `بارگذاری ${unavailableSections.join("، ")} ناموفق بود. اطلاعات بخش‌های دیگر همچنان نمایش داده می‌شود.`
          : "",
      );
    } finally {
      if (detailRequestId.current === requestId) setDetailLoading(false);
    }
  };
  const onFileChange = (key: string, file?: File) => {
    if (file) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      const supportedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];
      const supportedExtensions = ["jpg", "jpeg", "png", "webp"];
      if (
        !supportedTypes.includes(file.type) &&
        !supportedExtensions.includes(extension || "")
      ) {
        show("فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.", "error");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        show("حجم تصویر نباید بیشتر از ۵ مگابایت باشد.", "error");
        return;
      }
    }
    setFiles((current) => ({ ...current, [key]: file }));
    setPreviews((current) => {
      const old = current[key];
      if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
      return {
        ...current,
        [key]: file ? URL.createObjectURL(file) : undefined,
      };
    });
  };

  const setProductImageMain = async (image: AnyRecord) => {
    const productId = Number(idOf(editing || {}));
    if (!productId) {
      show("شناسهٔ محصول معتبر نیست.", "error");
      return;
    }
    setBusy(true);
    try {
      await updateProductImage(productId, image, true);
      await refreshProductImages(productId);
      show("تصویر اصلی محصول تغییر کرد.");
    } catch (cause) {
      show(
        cause instanceof Error ? cause.message : "تغییر تصویر اصلی ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteProductImage = async (image: AnyRecord) => {
    const productId = Number(idOf(editing || {}));
    const imageId = Number(
      norm(image, "productImageId") ?? norm(image, "imageId"),
    );
    if (
      !productId ||
      !imageId ||
      !(await confirm({ title: "حذف تصویر", message: "این تصویر از گالری محصول حذف شود؟", confirmLabel: "حذف تصویر", danger: true }))
    )
      return;
    const wasMain = Boolean(norm(image, "isMain") ?? norm(image, "isPrimary"));
    const fallback = productImages.find(
      (item) =>
        Number(norm(item, "productImageId") ?? norm(item, "imageId")) !==
        imageId,
    );
    setBusy(true);
    try {
      await api(`api/product-images/delete/${imageId}`, { method: "DELETE" });
      let remaining = await refreshProductImages(productId);
      if (
        wasMain &&
        remaining.length &&
        !remaining.some((item) =>
          Boolean(norm(item, "isMain") ?? norm(item, "isPrimary")),
        )
      ) {
        await updateProductImage(productId, fallback ?? remaining[0], true);
        remaining = await refreshProductImages(productId);
      }
      show("تصویر از گالری حذف شد.");
    } catch (cause) {
      show(
        cause instanceof Error ? cause.message : "حذف تصویر ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const save = async (keepProductOpen = true) => {
    if (busy) return;
    setFormValidationError("");
    const rejectForm = (message: string) => {
      setFormValidationError(message);
      show(message, "error");
    };
    if (config.readOnly) return;
    if (isScopedMedia && form.mediaScope === "sku" && !Number(form.skuId)) {
      rejectForm("برای اتصال رسانه، کد تنوع را انتخاب کنید.");
      return;
    }
    if (config.key === "users" && !editing) {
      if (!/^[A-Za-z0-9]{8,1024}$/.test(String(form.password ?? ""))) {
        rejectForm("رمز عبور کاربر جدید باید حداقل ۸ نویسه و فقط شامل حروف انگلیسی و عدد باشد.");
        return;
      }
      if (form.password !== form.confirmPassword) {
        rejectForm("رمز عبور و تکرار آن یکسان نیستند.");
        return;
      }
      if (
        !String(form.name ?? "").trim() ||
        !String(form.family ?? "").trim()
      ) {
        rejectForm("نام و نام خانوادگی کاربر الزامی است.");
        return;
      }
    }
    for (const field of config.fields) {
      const value = form[field.key];
      if (
        field.required && !files[field.key] &&
        !(
          config.key === "users" &&
          editing &&
          ["password", "confirmPassword"].includes(field.key)
        ) &&
        (value === undefined ||
          value === null ||
          String(value).trim() === "" ||
          (field.key.endsWith("Id") && Number(value) <= 0))
      ) {
        rejectForm(`${field.label} الزامی است`);
        return;
      }
      if (
        (field.type === "number" || field.type === "decimal") &&
        value !== "" &&
        value !== null &&
        (!Number.isFinite(Number(value)) ||
          ((config.key === "products" || isShippingMethod || isPaymentMethod) && Number(value) < 0) ||
          ((isShippingMethod || isPaymentMethod) && field.type === "number" && !Number.isInteger(Number(value))))
      ) {
        rejectForm(`مقدار ${field.label} نامعتبر است`);
        return;
      }
      if (field.type === "url" && String(value ?? "").trim()) {
        try {
          const parsed = new URL(String(value).trim());
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            throw new Error("unsupported protocol");
          }
        } catch {
          rejectForm(`آدرس ${field.label} باید با http:// یا https:// شروع شود.`);
          return;
        }
      }
      if (field.type === "json" && String(value ?? "").trim()) {
        try {
          JSON.parse(String(value));
        } catch {
          rejectForm(`${field.label} باید JSON معتبر باشد.`);
          return;
        }
      }
    }
    setBusy(true);
    try {
      const endpoint = editing ? config.update : config.create;
      if (!endpoint) throw new Error("عملیات برای این بخش تعریف نشده است.");
      const path = fillPath(endpoint.path, { id: idOf(editing || {}) });
      const body: AnyRecord = { ...form };
      if (isBundle) body.items = (form.items as BundleLine[]).map(({ productId, productSkuId, quantity }) => ({ productId, productSkuId, quantity }));
      if (isScopedSku || isScopedMedia) body.productId = scopeProductId;
      if (isScopedMedia) {
        body.skuId = form.mediaScope === "sku" ? Number(form.skuId) : null;
        delete body.mediaScope;
      }
      if (isFeature) {
        delete body.optionNamesInput;
        if (!editing && ["Select", "MultiSelect"].includes(String(form.dataType))) {
          body.optionNames = [...new Set(String(form.optionNamesInput ?? "").split(/[,،]/).map(name => name.trim()).filter(Boolean))];
        }
      }
      if (config.key === "products")
        body.vehicleModels = vehicleModelIds.map((id) => {
          const option = vehicleModelOptions.find((item) => item.id === id);
          return {
            vehicleModelId: id,
            vehicleModelName: option?.name ?? "",
            vehicleMakeName: option?.makeName ?? "",
          };
        });
      Object.keys(body).forEach((key) => {
        const field = config.fields.find((item) => item.key === key);
        if (files[key] || (config.key === "products" && key === "imageUrl")) {
          delete body[key];
          return;
        }
        if (
          body[key] === "" &&
          (field?.type === "number" || field?.type === "decimal")
        ) {
          // Keep empty foreign keys nullable, but preserve zero for optional numeric
          // value fields backed by non-nullable database columns (e.g. sort order).
          body[key] =
            field?.required ||
            ![
              "brandId",
              "supplierId",
              "maxPurchaseQuantity",
              "weight",
              "parentCategoryId",
              "optionId",
              "valueNumeric",
              "productSKUID",
              "skuId",
              ...(isDiscount ? ["maxUsageCount", "minimumPurchaseAmount"] : []),
            ].includes(key)
              ? 0
              : null;
        } else if (
          body[key] === "" &&
          [
            "brandId",
            "supplierId",
            "maxPurchaseQuantity",
            "weight",
            "parentCategoryId",
            "optionId",
            "valueNumeric",
          ].includes(key)
        ) {
          body[key] = null;
        } else if (
          body[key] === "" &&
          (field?.type === "date" || field?.type === "datetime")
        )
          body[key] = null;
        else if (body[key] === "") body[key] = "";
      });
      if (config.key === "users") {
        delete body.confirmPassword;
        if (editing) delete body.roleName;
        if (editing || !String(body.password ?? "").trim())
          delete body.password;
      }
      const catalogImageKey = config.key === "media" && String(form.mediaType || "Image") === "Image" ? "mediaUrl"
        : config.key === "vehiclesModels" || config.key === "categories" || config.key === "images" ? "imageUrl"
          : config.key === "brands" || config.key === "vehiclesMakes" ? "logoUrl" : null;
      if (catalogImageKey && files[catalogImageKey]) {
        const formData = new FormData();
        formData.append("file", files[catalogImageKey]!);
        formData.append("purpose", "catalog");
        const uploaded = unwrapData(await api<{ imageUrl: string }>("api/admin/catalog-settings/image", { method: "POST", formData }));
        const imageUrl = norm(uploaded, "imageUrl");
        if (typeof imageUrl !== "string" || !imageUrl.trim())
          throw new Error("بارگذاری تصویر انجام شد اما آدرس تصویر از سرور دریافت نشد.");
        body[catalogImageKey] = imageUrl;
      }
      if (editing) body[config.idKey] = Number(idOf(editing));
      const response = await api(path, { method: endpoint.method, body });
      if (config.key === "users" && editing) {
        const roleId = Number(form.roleName);
        if (roleId > 0) await api("api/Permissions/AssignRolesToUser", { method: "POST", body: { userId: Number(idOf(editing)), roleIds: [roleId] } });
      }
      show(editing ? config.singular + " ویرایش شد." : config.singular + " ایجاد شد.");
      if (isProduct) {
        const createdId = !editing ? Number(recordId(response, config.idKey)) : 0;
        if ((!keepProductOpen && !galleryDirty) || (!editing && !createdId)) {
          void closeModal(true);
        } else {
          const savedForm = createdId ? { ...form, productId: createdId } : form;
          if (createdId) {
            setEditing({ ...body, productId: createdId });
            setForm(savedForm);
          }
          formBaselineRef.current = editorStateSignature(savedForm, vehicleModelIds, {});
        }
      } else {
        void closeModal(true);
      }
      await load();
    } catch (cause) {
      show(
        cause instanceof Error ? cause.message : "ذخیره اطلاعات ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!modal) return;
    const saveWithShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!busy) void save();
      }
    };
    window.addEventListener("keydown", saveWithShortcut);
    return () => window.removeEventListener("keydown", saveWithShortcut);
  });
  useEffect(() => {
    if (!modal) return;
    const protectEditor = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeModal();
    };
    const protectPageExit = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges && !busy) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("keydown", protectEditor);
    window.addEventListener("beforeunload", protectPageExit);
    return () => {
      window.removeEventListener("keydown", protectEditor);
      window.removeEventListener("beforeunload", protectPageExit);
    };
  });

  const remove = async (row: AnyRecord) => {
    const id = idOf(row);
    if (!config.delete || id === undefined || id === null || id === "") return;
    const requestKey = `${config.key}:${String(id)}`;
    if (deleteRequestsRef.current.has(requestKey)) return;
    deleteRequestsRef.current.add(requestKey);
    try {
      const recordName = [
        "productName",
        "name",
        "title",
        "subject",
        "code",
        "slug",
      ]
        .map((key) => norm(row, key))
        .find((value) => typeof value === "string" && value.trim());
      const identity = recordName
        ? `«${recordName.trim().slice(0, 120)}» (شناسه ${id})`
        : `با شناسه ${id}`;
      if (
        !(await confirm({
          title: `حذف ${config.singular}`,
          message: `${config.singular} ${identity} برای همیشه حذف شود؟`,
          confirmLabel: `حذف ${config.singular}`,
          danger: true,
        }))
      )
        return;
      await api(fillPath(config.delete.path, { id }), {
        method: "DELETE",
      });
      show("حذف انجام شد.");
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "حذف ناموفق بود.", "error");
    } finally {
      deleteRequestsRef.current.delete(requestKey);
    }
  };
  const total = useMemo(
    () =>
      raw?.totalCount ??
      raw?.data?.totalCount ??
      raw?.mainResults?.totalCount ??
      raw?.total ??
      rows.length,
    [raw, rows],
  );
  const childCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const category of categories) {
      if (category.parentId !== null) counts.set(category.parentId, (counts.get(category.parentId) ?? 0) + 1);
    }
    return counts;
  }, [categories]);
  const categoryRows = useMemo(() => {
    if (!isCategory) return [];
    const key = normalizeCategorySearch(query);
    const parentId = categoryBrowsePath.at(-1) ?? null;
    const parents = new Map(categories.map(item => [item.id, item.parentId]));
    return categories.filter(category => {
      if (!key) return category.parentId === parentId;
      if (!normalizeCategorySearch(category.name).includes(key) && String(category.id) !== key) return false;
      if (parentId === null) return true;
      const seen = new Set<number>();
      let candidate = category.parentId;
      while (candidate !== null && !seen.has(candidate)) {
        if (candidate === parentId) return true;
        seen.add(candidate);
        candidate = parents.get(candidate) ?? null;
      }
      return false;
    }).map(category => ({ ...category.record, categoryId: category.id, name: category.name } as AnyRecord));
  }, [isCategory, query, categories, categoryBrowsePath]);
  const brandCountries = useMemo(() => isBrand ? [...new Set(rows.flatMap(row => {
    const country = String(norm(row, "countryOfOrigin") ?? "").trim();
    return country ? [country] : [];
  }))].sort((a, b) => a.localeCompare(b, "fa")) : [], [isBrand, rows]);
  const referenceRows = useMemo(() => {
    if (isCategory) return categoryRows;
    if (!isReferenceList) return [];
    const term = normalizeCategorySearch(query);
    return rows.filter(row => {
      const name = isScopedSku ? [norm(row, "skuCode"), norm(row, "skuName")].filter(Boolean).join(" ")
        : isOrderStatus ? [norm(row, "title"), norm(row, "code")].filter(Boolean).join(" ")
        : String(norm(row, isCategoryFeature ? "featureName" : "name") ?? "");
      if (isFeatureOptions && Number(norm(row, "featureId")) !== optionFeatureId) return false;
      const filterKey = isOrderStatus ? "isFinal" : isBrand ? "countryOfOrigin" : isCategoryFeature ? "categoryId" : "dataType";
      if (!isFeatureOptions && referenceFilter && String(norm(row, filterKey) ?? "").trim() !== referenceFilter) return false;
      return !term || normalizeCategorySearch(name).includes(term) || String(norm(row, config.idKey)) === term;
    });
  }, [isCategory, isReferenceList, categoryRows, rows, query, referenceFilter, isBrand, isCategoryFeature, isFeatureOptions, optionFeatureId, isScopedSku, isOrderStatus, config.idKey]);
  const activeReferenceCount = referenceRows.filter(row => Boolean(norm(row, "isActive"))).length;
  const referenceCounts = { "": referenceRows.length, active: activeReferenceCount, inactive: referenceRows.length - activeReferenceCount };
  const vehicleActiveCount = rows.filter(row => Boolean(norm(row, "isActive"))).length;
  const vehicleCounts = { "": rows.length, active: vehicleActiveCount, inactive: rows.length - vehicleActiveCount };
  const warehouseActiveCount = rows.filter(row => Boolean(norm(row, "isActive"))).length;
  const warehouseCounts = { "": rows.length, active: warehouseActiveCount, inactive: rows.length - warehouseActiveCount };
  const filteredRows = useMemo(() => {
    if (isRoleCatalog) {
      const term = query.trim().toLocaleLowerCase();
      return [...rows].filter(row => {
        if (roleStatusFilter !== "all" && Boolean(norm(row, "isActive")) !== (roleStatusFilter === "active")) return false;
        return !term || [norm(row, "displayName"), norm(row, "roleName"), norm(row, "description"), norm(row, "roleLevel")]
          .some(value => value != null && String(value).toLocaleLowerCase().includes(term));
      }).sort((a, b) => String(norm(a, "displayName") ?? norm(a, "roleName") ?? "")
        .localeCompare(String(norm(b, "displayName") ?? norm(b, "roleName") ?? ""), "fa") * (roleSort === "asc" ? 1 : -1));
    }
    if (isReferenceList) {
      const result = referenceRows.filter(row => !categoryFilters.active ||
        Boolean(norm(row, "isActive")) === (categoryFilters.active === "active"));
      const nameKey = isOrderStatus ? "title" : isCategoryFeature ? "featureName" : "name";
      const id = (row: AnyRecord) => Number(norm(row, config.idKey));
      return result.sort((a, b) => categoryFilters.sortBy === "name"
        ? String(norm(a, nameKey) ?? "").localeCompare(String(norm(b, nameKey) ?? ""), "fa")
        : categoryFilters.sortBy === "newest" ? id(b) - id(a)
        : Number(norm(a, "displayOrder") ?? 0) - Number(norm(b, "displayOrder") ?? 0) || id(a) - id(b));
    }
    if (isVehicleCatalog) {
      const term = normalizeCategorySearch(query);
      const result = rows.filter(row => {
        if (categoryFilters.active && Boolean(norm(row, "isActive")) !== (categoryFilters.active === "active")) return false;
        if (isVehicleModel && vehicleMakeFilter && String(norm(row, "vehicleMakeId")) !== vehicleMakeFilter) return false;
        if (!term) return true;
        const makeName = isVehicleModel
          ? vehicleMakeOptions.find(option => option.value === String(norm(row, "vehicleMakeId")))?.label ?? ""
          : "";
        const searchable = [norm(row, "name"), norm(row, "countryOfOrigin"), norm(row, "bodyType"), makeName, norm(row, config.idKey)]
          .filter(value => value !== undefined && value !== null).join(" ");
        return normalizeCategorySearch(searchable).includes(term);
      });
      const id = (row: AnyRecord) => Number(norm(row, config.idKey));
      return result.sort((a, b) => categoryFilters.sortBy === "name"
        ? String(norm(a, "name") ?? "").localeCompare(String(norm(b, "name") ?? ""), "fa")
        : categoryFilters.sortBy === "newest" ? id(b) - id(a) : id(a) - id(b));
    }
    if (isWarehouse) {
      const term = normalizeCategorySearch(query);
      return rows.filter(row => {
        if (categoryFilters.active && Boolean(norm(row, "isActive")) !== (categoryFilters.active === "active")) return false;
        const searchable = [norm(row, "name"), norm(row, "city"), norm(row, "warehouseId")].filter(Boolean).join(" ");
        return !term || normalizeCategorySearch(searchable).includes(term);
      });
    }
    if (isProduct) return rows;
    const term = query.trim().toLocaleLowerCase();
    const matchingRows = rows.filter(row => !term || Object.values(row).some(value => value != null && typeof value !== "object" &&
      String(value).toLocaleLowerCase().includes(term)));
    if (config.key !== "users") return matchingRows;
    const filtered = matchingRows.filter(row => (!userRoleFilter || String(row.roleName ?? row.role ?? "") === userRoleFilter) && (userSegment === "all" ||
      (userSegment === "admins" ? isAdminAccount(row) : isActiveAccount(row) === (userSegment === "active"))));
    return [...filtered].sort((a, b) => userSort === "name"
      ? String([a.name, a.family].filter(Boolean).join(" ") || a.userName || "").localeCompare(String([b.name, b.family].filter(Boolean).join(" ") || b.userName || ""), "fa")
      : userSort === "last-login"
        ? new Date(b.lastLoginAt || 0).getTime() - new Date(a.lastLoginAt || 0).getTime()
        : Number(b.userId || 0) - Number(a.userId || 0));
  }, [rows, query, config.key, isProduct, isRoleCatalog, roleStatusFilter, roleSort, isReferenceList, isVehicleCatalog, isVehicleModel, isWarehouse, isCategoryFeature, isOrderStatus, config.idKey, referenceRows, categoryFilters, userSegment, userSort, userRoleFilter, vehicleMakeFilter, vehicleMakeOptions]);
  const categoryLocal = isReferenceList || isVehicleCatalog;
  const pagedRows =
    serverPaged && !categoryLocal
      ? filteredRows
      : filteredRows.slice((page - 1) * pageSize, page * pageSize);
  const visibleRows = pagedRows;
  const visibleTotal =
    categoryLocal || !serverPaged
      ? filteredRows.length
      : total;
  const categoryBreadcrumb = categoryBrowsePath
    .map((id) => categories.find((category) => category.id === id))
    .filter((item): item is CategoryOption => Boolean(item));
  const browseCategory = (id: number | string) => {
    const path: number[] = [];
    let item = categories.find(category => category.id === Number(id));
    while (item && !path.includes(item.id)) {
      path.unshift(item.id);
      if (item.parentId === null) break;
      item = categories.find(category => category.id === item?.parentId);
    }
    setCategoryBrowsePath(path);
    setQuery("");
    setPage(1);
  };
  const listLoading = isCategory ? categoryLoading : loading;
  const listError = isCategory ? categoryError : error;
  useEffect(() => {
    if (categoryLocal && !listLoading && !listError) {
      const last = Math.max(1, Math.ceil(filteredRows.length / pageSize));
      if (page > last) setPage(last);
    }
  }, [categoryLocal, listLoading, listError, filteredRows.length, page, pageSize]);
  const hasNext =
    serverPaged && !categoryLocal
      ? Number(total) > page * pageSize ||
        (Number(total) === rows.length && rows.length === pageSize)
      : filteredRows.length > page * pageSize;
  useEffect(() => {
    if (serverPaged && !categoryLocal && !loading && !error && page > 1 && rows.length === 0) {
      setPage((current) => Math.max(1, current - 1));
    }
  }, [serverPaged, categoryLocal, loading, error, page, rows.length]);
  const hasActiveFilters = Boolean(
    query.trim() ||
      (config.key === "products" &&
        (productFilters.brandId ||
          productFilters.categoryId ||
          productFilters.stock ||
          productFilters.sortBy !== "newest")) ||
      (config.key === "categories" &&
        (categoryFilters.active ||
          categoryFilters.sortBy !== "order" ||
          categoryBrowsePath.length)) ||
      ((isVehicleCatalog || isWarehouse) && (categoryFilters.active || categoryFilters.sortBy !== "order" || Boolean(vehicleMakeFilter))),
  );
  const clearActiveFilters = () => {
    setQuery("");
    setPage(1);
    setProductFilters({
      brandId: "",
      categoryId: "",
      stock: "",
      sortBy: "newest",
    });
    setCategoryFilters({ active: "", sortBy: "order" });
    setCategoryBrowsePath([]);
    setVehicleMakeFilter("");
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const renderEditorField = (field: FieldDef) =>
    config.key === "media" && field.key === "mediaUrl" ? (
      <Field
        key={field.key}
        f={{ ...field, type: String(form.mediaType || "Image") === "Image" ? "image" : "text" }}
        value={form[field.key]}
        preview={previews[field.key]}
        file={files[field.key]}
        onChange={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
        onFileChange={(file) => onFileChange(field.key, file)}
      />
    ) : config.key === "products" && field.key === "categoryId" ? (
      <CategorySelect
        key={field.key}
        value={form[field.key]}
        categories={categories}
        loading={categoryLoading}
        error={categoryError}
        onRetry={() => void loadCategories()}
        onChange={(value) =>
          setForm((current) => ({ ...current, categoryId: value }))
        }
      />
    ) : config.key === "vehiclesModels" && field.key === "vehicleMakeId" ? (
      <div key={field.key}><CatalogDropdown label="خودروساز *" searchable
        disabled={vehicleMakeLoading || vehicleMakeError}
        value={String(form.vehicleMakeId || "")}
        options={vehicleMakeOptions}
        placeholder={vehicleMakeLoading ? "در حال دریافت خودروسازها…" : vehicleMakeError ? "دریافت خودروسازها ناموفق بود" : "انتخاب خودروساز با نام"}
        onChange={(value) => setForm(current => ({ ...current, vehicleMakeId: Number(value) }))}
      />{vehicleMakeError && <button type="button" className="ghost" onClick={() => setVehicleMakeRetry(value => value + 1)}>دریافت دوباره خودروسازها</button>}</div>
    ) : config.key === "warehouses" && field.key === "preparationTimeHours" ? (
      <Field
        key={field.key}
        f={{ ...field, label: "زمان آماده‌سازی (روز)", type: "number", placeholder: "۱" }}
        value={Number(form.preparationTimeHours) > 0 ? Number(form.preparationTimeHours) / 24 : ""}
        onChange={(value) => setForm(current => ({ ...current, preparationTimeHours: value === "" ? "" : Number(value) * 24 }))}
        onFileChange={(file) => onFileChange(field.key, file)}
      />
    ) : config.key === "paymentMethods" && field.key === "methodType" ? (
      <CatalogDropdown key={field.key} label="نوع پرداخت *"
        value={String(form.methodType || "")}
        placeholder="انتخاب روش پرداخت"
        options={[
          { value: "ONLINE", label: "پرداخت آنلاین" },
          { value: "INSTALLMENT", label: "پرداخت اقساطی" },
          { value: "WALLET", label: "کیف پول" },
          { value: "COD", label: "پرداخت در محل" },
        ]}
        onChange={(value) => setForm(current => ({ ...current, methodType: value }))}
      />
    ) : config.key === "products" && field.key === "brandId" ? (
      <BrandSelect
        key={field.key}
        value={form[field.key]}
        brands={brands}
        loading={brandLoading}
        error={brandError}
        onRetry={() => void loadBrands()}
        onChange={(value) =>
          setForm((current) => ({ ...current, brandId: value }))
        }
      />
    ) : config.key === "categories" && field.key === "parentCategoryId" ? (
      <CatalogDropdown
        key={field.key}
        label="دسته والد"
        searchable
        value={String(form.parentCategoryId || "")}
        options={[
          { value: "", label: "دسته اصلی (بدون والد)" },
          ...orderedCategoryOptions(
            categories.filter(
              (category) =>
                !wouldCycle(category.id, Number(idOf(editing || {}))),
            ),
          ),
        ]}
        placeholder="انتخاب دسته والد"
        onChange={(value) =>
          setForm((current) => ({
            ...current,
            parentCategoryId: value ? Number(value) : null,
          }))
        }
      />
    ) : config.key === "productDiscounts" && field.key === "discountType" ? (
      <CatalogDropdown
        key={field.key}
        label="نوع تخفیف *"
        value={String(form.discountType || "")}
        options={[
          ...(!["Percentage", "Amount", ""].includes(
            String(form.discountType || ""),
          )
            ? [
                {
                  value: String(form.discountType),
                  label: "نوع ثبت‌شده نامعتبر است؛ اصلاح کنید",
                },
              ]
            : []),
          { value: "Percentage", label: "درصدی" },
          { value: "Amount", label: "مبلغ ثابت" },
        ]}
        placeholder="انتخاب نوع تخفیف"
        onChange={(value) =>
          setForm((current) => ({ ...current, discountType: value }))
        }
      />
    ) : config.key === "features" && field.key === "dataType" ? (
      <CatalogDropdown
        key={field.key}
        label="نوع مقدار *"
        value={String(form.dataType || "Text")}
        options={["Text", "Number", "Boolean", "Select", "MultiSelect"].map(
          (type) => ({ value: type, label: featureTypeName(type) }),
        )}
        placeholder="انتخاب نوع مقدار"
        onChange={(value) =>
          setForm((current) => ({ ...current, dataType: value }))
        }
      />
    ) : config.key === "images" && field.key === "imageType" ? (
      <CatalogDropdown
        key={field.key}
        label="نوع تصویر"
        value={String(form.imageType || "Gallery")}
        options={[
          { value: "Main", label: "تصویر اصلی" },
          { value: "Gallery", label: "گالری" },
          { value: "Thumbnail", label: "بندانگشتی" },
          { value: "Variant", label: "تنوع محصول" },
        ]}
        placeholder="انتخاب نوع تصویر"
        onChange={(value) =>
          setForm((current) => ({ ...current, imageType: value }))
        }
      />
    ) : config.key === "media" && field.key === "mediaType" ? (
      <CatalogDropdown
        key={field.key}
        label="نوع مدیا *"
        value={String(form.mediaType || "Image")}
        options={[
          { value: "Image", label: "تصویر" },
          { value: "Video", label: "ویدیو" },
          { value: "Document", label: "سند یا راهنما" },
        ]}
        placeholder="انتخاب نوع رسانه"
        onChange={value => {
          if (value !== "Image") onFileChange("mediaUrl", undefined);
          setForm(current => ({ ...current, mediaType: value }));
        }}
      />
    ) : config.key === "videos" && field.key === "displayType" ? (
      <CatalogDropdown
        key={field.key}
        label="نوع نمایش"
        value={String(form.displayType || "Gallery")}
        options={[
          { value: "Main", label: "ویدیوی اصلی" },
          { value: "Gallery", label: "گالری ویدیو" },
          { value: "Tutorial", label: "آموزش نصب یا استفاده" },
        ]}
        placeholder="انتخاب نوع نمایش"
        onChange={(value) =>
          setForm((current) => ({ ...current, displayType: value }))
        }
      />
    ) : config.key === "users" && field.key === "roleName" ? (
      <div className="resource-reference-field" key={field.key}>
        <CatalogDropdown
          label={editing ? "نقش کاربر *" : "نقش پیش‌فرض کاربر *"}
          searchable
          disabled={rolesLoading}
          value={String(form.roleName || "")}
          options={roles.map((role) => {
            const name = String(
              norm(role, "roleName") ?? norm(role, "name") ?? "",
            );
            return {
              value: editing ? String(norm(role, "roleId") ?? norm(role, "id") ?? "") : name,
              label: String(norm(role, "displayName") ?? name),
            };
          })}
          placeholder={rolesLoading ? "در حال دریافت نقش‌ها…" : "انتخاب نقش"}
          onChange={(value) =>
            setForm((current) => ({ ...current, roleName: value }))
          }
        />
        {editing && <small className="resource-role-hint">تغییر نقش پس از ذخیرهٔ مشخصات کاربر به‌صورت مستقل ثبت می‌شود.</small>}
        {!rolesLoading && !roles.length && (
          <div className="resource-reference-error">
            <span>فهرست نقش‌ها دریافت نشد.</span>
            <button type="button" className="ghost" onClick={() => void loadRoles()}>
              تلاش مجدد
            </button>
          </div>
        )}
      </div>
    ) : config.key === "productDiscounts" && field.key === "productId" ? (
      <ProductMultiReferenceField
        value={Array.isArray(form.productIds) ? form.productIds : Number(form.productId) > 0 ? [Number(form.productId)] : []}
        onChange={(ids) => setForm((current) => ({ ...current, productIds: ids, productId: ids[0] ?? 0 }))}
      />
    ) : config.key === "products" && field.key === "supplierId" ? (
      <CatalogDropdown
        key={field.key}
        label="تأمین‌کننده"
        searchable
        disabled={supplierLoading || !!supplierError}
        value={String(form.supplierId || "")}
        options={suppliers.map((supplier) => ({ value: String(supplier.id), label: supplier.name }))}
        placeholder={supplierLoading ? "در حال دریافت تأمین‌کننده‌ها…" : supplierError || "بدون تأمین‌کننده / انتخاب تأمین‌کننده"}
        onChange={(value) => setForm((current) => ({ ...current, supplierId: value ? Number(value) : null }))}
      />
    ) : field.key === "productId" ? (
      <ProductReferenceField
        key={field.key}
        value={form.productId}
        required={field.required}
        onChange={(value) =>
          setForm((current) => ({ ...current, productId: value }))
        }
      />
    ) : (config.key === "featureOptions" ||
        config.key === "categoryFeatures" || config.key === "featureValues") &&
      field.key === "featureId" ? (
      <CatalogDropdown
        key={field.key}
        label="ویژگی *"
        searchable
        disabled={featureLoading || !!featureError || isFeatureOptions}
        value={String(form.featureId || "")}
        options={(isFeatureOptions ? selectableFeatures : features).map((feature) => ({
          value: String(feature.id),
          label:
            `${feature.name} · ${featureTypeName(feature.dataType)}` +
            (features.filter((item) => item.name === feature.name).length > 1
              ? ` · ${feature.id}`
              : ""),
        }))}
        placeholder={
          featureLoading
            ? "در حال دریافت ویژگی‌ها…"
            : featureError || "انتخاب ویژگی"
        }
          onChange={(value) => setForm((current) => ({
            ...current,
            featureId: Number(value),
            valueString: "",
            valueNumeric: null,
            valueBoolean: null,
            optionId: null,
          }))}
      />
    ) : config.key === "featureValues" && field.key === "optionId" ? (
      <CatalogDropdown
        key={field.key}
        label="گزینهٔ ویژگی"
        searchable
        disabled={!Number(form.featureId)}
        value={String(form.optionId || "")}
        options={featureOptionRows
          .filter((option) => Number(norm(option, "featureId")) === Number(form.featureId))
          .map((option) => ({ value: String(norm(option, "featureOptionId") ?? norm(option, "id") ?? ""), label: String(norm(option, "name") ?? "") }))
          .filter((option) => option.value)}
        placeholder={Number(form.featureId) ? "انتخاب گزینه یا خالی گذاشتن" : "ابتدا ویژگی را انتخاب کنید"}
        onChange={(value) => setForm((current) => ({ ...current, optionId: value ? Number(value) : null }))}
      />
    ) : (config.key === "warranties" && field.key === "productSKUID" || config.key === "media" && field.key === "skuId") ? (
      <CatalogDropdown
        key={field.key}
        label={isScopedMedia ? "کد تنوع *" : "SKU"}
        searchable
        disabled={!Number(form.productId) || skuOptionsLoading}
        value={String(form[field.key] || "")}
        options={skuOptions}
        placeholder={!Number(form.productId) ? "ابتدا محصول را انتخاب کنید" : skuOptionsLoading ? "در حال دریافت SKUها…" : "بدون SKU / انتخاب SKU"}
        onChange={(value) => setForm((current) => ({ ...current, [field.key]: value ? Number(value) : null }))}
      />
    ) : config.key === "categoryFeatures" && field.key === "categoryId" ? (
      <CatalogDropdown
        key={field.key}
        label="دسته‌بندی *"
        searchable
        disabled={categoryLoading || !!categoryError}
        value={String(form.categoryId || "")}
        options={orderedCategoryOptions(categories)}
        placeholder={
          categoryLoading
            ? "در حال دریافت دسته‌ها…"
            : categoryError || "انتخاب دسته‌بندی"
        }
        onChange={(value) =>
          setForm((current) => ({ ...current, categoryId: Number(value) }))
        }
      />
    ) : (
      <Field
        key={field.key}
        f={
          config.key === "productDiscounts" && field.key === "discountValue"
            ? {
                ...field,
                label: form.discountType === "Percentage"
                  ? "درصد تخفیف (۰ تا ۱۰۰)"
                  : form.discountType === "Amount"
                    ? "مبلغ تخفیف (ریال)"
                    : "مقدار تخفیف",
              }
            : config.key === "productDiscounts" && field.key === "minimumPurchaseAmount"
              ? { ...field, label: "حداقل خرید (ریال)" }
              : config.key === "users" && ["name", "family"].includes(field.key)
                ? { ...field, required: true }
                : field
        }
        value={form[field.key]}
        preview={previews[field.key]}
        file={files[field.key]}
        onChange={(value) =>
          setForm((current) => ({ ...current, [field.key]: value }))
        }
        onFileChange={(file) => onFileChange(field.key, file)}
      />
    );
  const editorFields = config.fields.filter(
    (field) =>
      !(field.readOnly && !editing) &&
      !(isScopedMedia && field.key === "productId") &&
      !(isScopedMedia && form.mediaScope !== "sku" && field.key === "skuId") &&
      !(config.key === "products" && editing && field.key === "imageUrl") &&
      !(
        config.key === "users" &&
        editing &&
        ["roleName", "password", "confirmPassword"].includes(field.key)
      ) &&
      !(config.key === "featureValues" && (() => {
        const selectedType = String(features.find((feature) => feature.id === Number(form.featureId))?.dataType ?? "").toLowerCase();
        const allowedKey = selectedType === "text" ? "valueString" : selectedType === "number" ? "valueNumeric" : selectedType === "boolean" ? "valueBoolean" : ["select", "multiselect"].includes(selectedType) ? "optionId" : "";
        return ["valueString", "valueNumeric", "valueBoolean", "optionId"].includes(field.key) && field.key !== allowedKey;
      })()),
  );
  const productBasicFields = ["productName", "productCode", "categoryId", "brandId", "basePrice",
    "maxPurchaseQuantity", "supplierId", "weight", "displayOrder"];
  const editorSingular = isCategoryFeature ? "ویژگی دسته" : config.singular;
  const userCounts = config.key === "users" ? {
    all: rows.length,
    admins: rows.filter(isAdminAccount).length,
    active: rows.filter(isActiveAccount).length,
    inactive: rows.filter(row => !isActiveAccount(row)).length,
  } : { all: 0, admins: 0, active: 0, inactive: 0 };
  const productPageCount = Math.max(1, Math.ceil(Number(visibleTotal) / pageSize));
  const productPages = [...new Set([1, page - 1, page, page + 1, productPageCount])]
    .filter(number => number >= 1 && number <= productPageCount).sort((a, b) => a - b);
  const rowForId = (id: number) => visibleRows.find(row => Number(idOf(row)) === id);
  const firstProductRow = (page - 1) * pageSize + 1;
  const lastProductRow = firstProductRow + visibleRows.length - 1;

  return (
    <>
    {isFeatureOptions && <section className={"card " + categoryStyles.featureContext} aria-label="ویژگی انتخابی">
      <CatalogDropdown label="ویژگی انتخابی" searchable value={String(optionFeatureId ?? "")}
        options={selectableFeatures.map(feature => ({ value: String(feature.id), label: feature.name }))}
        placeholder={featureLoading ? "در حال دریافت ویژگی‌ها…" : "ویژگی انتخابی در دسترس نیست"}
        disabled={featureLoading || !selectableFeatures.length}
        onChange={id => { setPage(1); setReferenceFilter(id); setQuery(""); }} />
      <div><span>نوع داده</span><strong>{optionFeature ? featureTypeName(optionFeature.dataType) : "—"}</strong></div>
      {featureError && <div role="alert">{featureError}<button type="button" className="ghost" onClick={() => void loadFeatures()}>تلاش مجدد</button></div>}
    </section>}
    {isScopedSku && !loading && !error && <dl className={categoryStyles.skuMetrics} aria-label="خلاصه تنوع‌ها">
      <div><dt>تنوع</dt><dd>{rows.length.toLocaleString("fa-IR")}</dd></div>
      <div><dt>موجودی کل</dt><dd>{rows.reduce((sum, row) => sum + Number(norm(row, "stockQuantity") ?? 0), 0).toLocaleString("fa-IR")}</dd></div>
      <div><dt>تنوع فعال</dt><dd>{rows.filter(row => Boolean(norm(row, "isActive"))).length.toLocaleString("fa-IR")}</dd></div>
    </dl>}
    <div className={isCatalogList ? catalogStyles.surface : undefined}>
      {isProduct ? <ProductListControls
        filters={productFilters}
        onFilters={next => { setPage(1); setProductFilters(next); }}
        categories={orderedCategoryOptions(categories)}
        brands={brands.map(brand => ({ value: String(brand.id), label: brand.name }))}
        counts={raw?.data?.catalogCounts ?? raw?.catalogCounts}
        columns={catalogColumns}
        onColumns={setCatalogColumns}
        query={query}
        onQuery={next => { setPage(1); setQuery(next); }}
        searchRef={searchInputRef}
        onCreate={openCreate}
      /> : isCategory ? <CategoryCatalogControls
        query={query}
        onQuery={next => { setPage(1); setQuery(next); }}
        searchRef={searchInputRef}
        status={categoryFilters.active}
        counts={categoryLoading || categoryError ? null : referenceCounts}
        onStatus={active => { setPage(1); setCategoryFilters(current => ({ ...current, active })); }}
        sort={categoryFilters.sortBy}
        onSort={sortBy => { setPage(1); setCategoryFilters(current => ({ ...current, sortBy })); }}
        filterValue={categoryBrowsePath.at(-1)?.toString() ?? ""}
        options={orderedCategoryOptions(categories)}
        onFilter={browseCategory}
        onCreate={openCreate}
      /> : isFlatReference ? <CategoryCatalogControls
        variant={isOrderStatus ? "order-status" : isTag ? "tag" : isScopedSku ? "sku" : isBrand ? "brand" : isCategoryFeature ? "category-feature" : isFeatureOptions ? "feature-option" : "feature"}
        query={query}
        onQuery={next => { setPage(1); setQuery(next); }}
        searchRef={searchInputRef}
        status={categoryFilters.active}
        counts={loading || error ? null : referenceCounts}
        onStatus={active => { setPage(1); setCategoryFilters(current => ({ ...current, active })); }}
        sort={categoryFilters.sortBy}
        onSort={sortBy => { setPage(1); setCategoryFilters(current => ({ ...current, sortBy })); }}
        filterValue={referenceFilter}
        options={isBrand ? brandCountries.map(country => ({ value: country, label: country }))
          : isCategoryFeature ? orderedCategoryOptions(categories)
          : isOrderStatus ? [{ value: "true", label: "نهایی" }, { value: "false", label: "غیرنهایی" }]
          : ["Text", "Number", "Boolean", "Select", "MultiSelect"].map(value => ({ value, label: featureTypeName(value) }))}
        onFilter={value => { setPage(1); setReferenceFilter(value); }}
        onCreate={openCreate}
        createDisabled={isFeatureOptions && !optionFeatureId}
      /> : <>

      {!isRoleCatalog && !isUser && <div className="page-head">
        <div>
          <div className="eyebrow">{config.group}</div>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        {!config.readOnly && config.create && (
          <button className="primary" type="button" onClick={openCreate}>
            ＋ افزودن {config.singular}
          </button>
        )}
      </div>}
      {(isVehicleCatalog || isWarehouse) && <nav className="vehicle-catalog-status" aria-label={`فیلتر وضعیت ${config.title}`}>{([['','همه'],['active','فعال'],['inactive','غیرفعال']] as const).map(([value,label])=><button key={value || 'all'} type="button" aria-pressed={categoryFilters.active===value} className={categoryFilters.active===value?'active':''} onClick={()=>{setPage(1);setCategoryFilters(current=>({...current,active:value}));}}><span>{label}</span><b>{(isWarehouse ? warehouseCounts : vehicleCounts)[value].toLocaleString('fa-IR')}</b></button>)}</nav>}
      {isUser ? null : isRoleCatalog ? <div className="role-catalog-toolbar">
        <label className="searchbox">
          <Search size={16} aria-hidden="true" />
          <input ref={searchInputRef} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="جست‌وجوی نقش" aria-label="جست‌وجوی نقش" aria-keyshortcuts="/" />
          {query && <button type="button" className="search-clear" onClick={() => { setQuery(""); setPage(1); }} aria-label="پاک کردن جست‌وجو">×</button>}
        </label>
        <div className="role-catalog-toolbar-actions">
          <button type="button" className="primary" onClick={openCreate}>＋ نقش جدید</button>
          <button type="button" className="role-catalog-icon-button" onClick={() => setRoleSort(value => value === "asc" ? "desc" : "asc")} aria-label={roleSort === "asc" ? "مرتب‌سازی عنوان از الف تا ی" : "مرتب‌سازی عنوان از ی تا الف"} title={roleSort === "asc" ? "مرتب‌سازی از الف تا ی" : "مرتب‌سازی از ی تا الف"}><ArrowDownUp size={17}/></button>
          <div className="role-catalog-filter-wrap">
            <button type="button" className={`role-catalog-icon-button${roleStatusFilter !== "all" ? " active" : ""}`} aria-label="فیلتر وضعیت نقش‌ها" aria-expanded={roleFilterOpen} onClick={() => setRoleFilterOpen(value => !value)}><SlidersHorizontal size={17}/></button>
            {roleFilterOpen && <div className="role-catalog-filter-menu" role="group" aria-label="وضعیت نقش‌ها">{([['all','همه نقش‌ها'],['active','فعال'],['inactive','غیرفعال']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={roleStatusFilter === value} onClick={() => { setRoleStatusFilter(value); setPage(1); setRoleFilterOpen(false); }}>{label}</button>)}</div>}
          </div>
        </div>
      </div> : <div
        className={`toolbar ${config.key === "products" || config.key === "categories" ? "products-toolbar" : ""}`}
      >
        <div className="searchbox">
          <span aria-hidden="true">⌕</span>
          <input
            ref={searchInputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (config.key === "categories" || config.key === "users" || isVehicleCatalog || isWarehouse) setPage(1);
            }}
            placeholder={isVehicleMake ? "جست‌وجوی خودروساز یا کشور" : isVehicleModel ? "جست‌وجوی مدل، خودروساز یا نوع بدنه" : isWarehouse ? "جست‌وجوی نام یا شهر" : config.searchKey ? "جست‌وجو..." : "فیلتر در نتایج..."}
            aria-label={`جست‌وجوی ${config.title}`}
            aria-keyshortcuts="/"
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery("")}
              aria-label="پاک کردن جست‌وجو"
            >
              ×
            </button>
          )}
        </div>
        {isVehicleModel && <label className="vehicle-make-filter"><span>خودروساز</span><select value={vehicleMakeFilter} onChange={event=>{setVehicleMakeFilter(event.target.value);setPage(1);}}><option value="">همه خودروسازها</option>{vehicleMakeOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
        <button type="button" onClick={() => void load()} className="ghost">
          ↻ بروزرسانی
        </button>
        {hasActiveFilters && (
          <button
            type="button"
            className="clear-filters"
            onClick={clearActiveFilters}
          >
            <X size={15} /> پاک‌کردن فیلترها
          </button>
        )}
        <div className="count" aria-live="polite">
          {Number(visibleTotal || 0).toLocaleString("fa-IR")}{" "}
          {config.key === "categories" ? "دسته" : "رکورد"}
        </div>
      </div>}
      </>}
      {isCategory && <nav className={categoryStyles.crumbs} aria-label="مسیر دسته‌بندی">
        <button type="button" aria-current={!categoryBrowsePath.length ? "location" : undefined} onClick={() => browseCategory("")}>ریشه</button>
        {categoryBreadcrumb.map((category, index) => <Fragment key={category.id}>
          <span aria-hidden="true">‹</span>
          <button type="button" aria-current={index === categoryBreadcrumb.length - 1 ? "location" : undefined}
            onClick={() => browseCategory(category.id)}>{category.name}</button>
        </Fragment>)}
      </nav>}
      {isCatalogList && <div className={catalogStyles.listInfo}>
        <span aria-live="polite">{!listLoading && !listError && (visibleRows.length
          ? `${firstProductRow.toLocaleString("fa-IR")} تا ${lastProductRow.toLocaleString("fa-IR")} از ${Number(visibleTotal).toLocaleString("fa-IR")} ردیف`
          : "۰ ردیف")}</span>
        <PageSizePicker value={pageSize} values={[10, 25, 50, 100]}
          onChange={size => { setPage(1); setPageSize(size); }} />
      </div>}
      <div className="card table-card">
        {listError ? (
          <div className="error-state">
            <b>دریافت اطلاعات ناموفق بود</b>
            <span>{listError}</span>
            <button type="button" onClick={() => void load()}>
              تلاش مجدد
            </button>
          </div>
        ) : listLoading ? (
          <div className="loading">
            <i />
            <span>در حال دریافت اطلاعات از بک‌اند...</span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="empty">
            <b>داده‌ای یافت نشد</b>
            <span>
              {config.key === "categories" && !query.trim()
                ? "در این سطح زیر‌دسته‌ای ثبت نشده است."
                : isFeatureOptions && !query.trim()
                  ? optionFeatureId ? "برای این ویژگی گزینه‌ای در وضعیت انتخاب‌شده وجود ندارد." : "برای مشاهده گزینه‌ها یک ویژگی انتخاب کنید."
                  : "پاسخ API خالی است یا فیلتر فعلی نتیجه‌ای ندارد."}
            </span>
          </div>
        ) : isOrderStatus ? (
          <CategoryCatalogTable variant="order-status"
            rows={visibleRows.map(row => ({
              id: Number(idOf(row)),
              name: String(norm(row, "title") || "—"),
              summary: String(norm(row, "code") || "—"),
              order: Number(norm(row, "displayOrder") ?? 0),
              active: Boolean(norm(row, "isFinal")),
            }))}
            onEdit={id => { const row = rowForId(id); if (row) void openEdit(row); }}
            onDetails={id => { const row = rowForId(id); if (row) void openDetails(row); }}
            onDelete={id => { const row = rowForId(id); if (row) void remove(row); }}
          />
        ) : (isTag || isScopedSku) ? (
          <CategoryCatalogTable variant={isTag ? "tag" : "sku"}
            rows={visibleRows.map(row => ({
              id: Number(idOf(row)), name: String(norm(row, isTag ? "name" : "skuCode") ?? "—"),
              summary: String(norm(row, isTag ? "description" : "skuName") || "—"),
              active: Boolean(norm(row, "isActive")),
              price: isScopedSku ? Number(norm(row, "price") ?? 0) : undefined,
              stock: isScopedSku ? Number(norm(row, "stockQuantity") ?? 0) : undefined,
            }))}
            onEdit={id => { const row = rowForId(id); if (row) void openEdit(row); }}
            onDetails={id => { const row = rowForId(id); if (row) void openDetails(row); }}
            onDelete={id => { const row = rowForId(id); if (row) void remove(row); }}
          />
        ) : isFeatureList ? (
          <CategoryCatalogTable variant={isCategoryFeature ? "category-feature" : isFeatureOptions ? "feature-option" : "feature"}
            rows={visibleRows.map(row => ({
              id: Number(norm(row, config.idKey)), name: String(norm(row, isCategoryFeature ? "featureName" : "name") ?? "—"),
              active: Boolean(norm(row, "isActive")),
              summary: isCategoryFeature
                ? [norm(row, "parentCategoryName"), norm(row, "categoryName")].filter(Boolean).join(" / ") || "—"
                : isFeatureOptions ? optionFeature?.name ?? "—"
                : [featureTypeName(norm(row, "dataType")), norm(row, "unit")].filter(value => value && value !== "-").join(" · "),
              order: isFeatureOptions ? Number(norm(row, "displayOrder") ?? 0) : undefined,
            }))}
            onEdit={id => { const row = rowForId(id); if (row) void openEdit(row); }}
            onDetails={id => { const row = rowForId(id); if (row) void openDetails(row); }}
            onDelete={id => { const row = rowForId(id); if (row) void remove(row); }}
          />
        ) : config.key === "users" ? (
          <UserAccountsTable
            rows={visibleRows}
            query={query}
            onQuery={next => { setQuery(next); setPage(1); }}
            onCreate={openCreate}
            roleFilter={userRoleFilter}
            roleOptions={[...new Set(rows.map(row => String(row.roleName ?? row.role ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fa"))}
            onRoleFilter={value => { setUserRoleFilter(value); setPage(1); }}
            onEdit={(row) => void openEdit(row)}
            onDetails={(row) => void openDetails(row)}
            onDelete={(row) => void remove(row)}
            segment={userSegment}
            counts={userCounts}
            onSegmentChange={segment => { setPage(1); setUserSegment(segment); }}
            sortBy={userSort}
            onSortChange={sortBy => { setPage(1); setUserSort(sortBy); }}
          />
        ) : config.key === "roles" ? (
          <RoleCatalogTable
            rows={visibleRows}
            onEdit={row => void openEdit(row)}
            onDetails={row => void openDetails(row)}
            onDelete={row => void remove(row)}
          />
        ) : isBrand ? (
          <CategoryCatalogTable variant="brand"
            rows={visibleRows.map(row => ({
              id: Number(norm(row, "brandId")), name: String(norm(row, "name")),
              active: Boolean(norm(row, "isActive")), summary: String(norm(row, "countryOfOrigin") || "—"),
            }))}
            onEdit={id => { const row = rowForId(id); if (row) void openEdit(row); }}
            onDetails={id => { const row = rowForId(id); if (row) void openDetails(row); }}
            onDelete={id => { const row = rowForId(id); if (row) void remove(row); }}
            onAssign={onAssignBrand ? id => {
              const row = rowForId(id);
              if (row) onAssignBrand({ brandId: id, name: String(norm(row, "name")) });
            } : undefined}
          />
        ) : config.key === "productDiscounts" ? (
          <DiscountCampaignCards
            rows={visibleRows}
            onEdit={(row) => void openEdit(row)}
            onDetails={(row) => void openDetails(row)}
            onDelete={(row) => void remove(row)}
          />
        ) : isCategory ? (
          <CategoryCatalogTable
            rows={visibleRows.map(row => {
              const id = Number(norm(row, "categoryId"));
              const count = norm(row, "productCount");
              const children = childCounts.get(id) ?? 0;
              return { id, name: String(norm(row, "name")), active: Boolean(norm(row, "isActive")), hasChildren: children > 0,
                summary: children.toLocaleString("fa-IR") + " زیرگروه" + (count == null ? "" : " · " + Number(count).toLocaleString("fa-IR") + " قطعه") };
            })}
            onBrowse={browseCategory}
            onEdit={id => { const row = visibleRows.find(item => Number(norm(item, "categoryId")) === id); if (row) void openEdit(row); }}
            onDetails={id => { const row = visibleRows.find(item => Number(norm(item, "categoryId")) === id); if (row) void openDetails(row); }}
            onDelete={id => { const row = visibleRows.find(item => Number(norm(item, "categoryId")) === id); if (row) void remove(row); }}
          />
        ) : config.key === "images" ? (
          <ImageLibrary
            rows={visibleRows}
            onEdit={(row) => void openEdit(row)}
            onDetails={(row) => void openDetails(row)}
            onDelete={(row) => void remove(row)}
          />
        ) : config.key === "products" ? (
          <ProductCatalogTable
            rows={visibleRows}
            columns={catalogColumns}
            categories={categories}
            categoryLoading={categoryLoading}
            categoryError={categoryError}
            onRetryCategories={() => void loadCategories()}
            vehicleOptions={vehicleModelOptions}
            vehicleLoading={vehicleModelsLoading}
            onSaved={() => void load()}
            onEdit={(row) => void openEdit(row)}
            onDetails={(row) => void openDetails(row)}
            onDelete={(row) => void remove(row)}
          />
        ) : (
          <div className="table-wrap">
            <table className={`resource-data-table${isVehicleMake ? " resource-vehicle-makes" : ""}${isVehicleModel ? " resource-vehicle-models" : ""}`}>
              <thead>
                <tr>
                  {config.columns.map((column) => (
                    <th key={column.key}>{column.label}</th>
                  ))}
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, index) => {
                  const rowId = Number(idOf(row));
                  const childrenCount =
                    config.key === "categories"
                      ? categories.filter(
                          (category) => category.parentId === rowId,
                        ).length
                      : 0;
                  return (
                    <tr
                      key={String(idOf(row) ?? index)}
                      onClick={() => void openDetails(row)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          void openDetails(row);
                        }
                      }}
                      tabIndex={0}
                    >
                      {config.columns.map((column) => (
                        <td key={column.key} data-label={column.label}>
                          {config.key === "categories" &&
                          column.key === "name" ? (
                            <div className="category-name-cell">
                              <b>{String(norm(row, "name") ?? "—")}</b>
                              {childrenCount > 0 && (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setCategoryBrowsePath((current) => [
                                      ...current,
                                      rowId,
                                    ]);
                                    setQuery("");
                                    setPage(1);
                                  }}
                                >
                                  <span>
                                    {childrenCount.toLocaleString("fa-IR")}{" "}
                                    زیر‌دسته
                                  </span>
                                  <ChevronDown size={15} />
                                </button>
                              )}
                            </div>
                          ) : column.render === "vehicle-maker" ? (
                            <div className="vehicle-make-identity">
                              <AdminImage
                                className="thumb"
                                src={resolveImageUrl(norm(row, "logoUrl"))}
                                alt={String(norm(row, "name") ?? "تصویر خودروساز")}
                                fallbackLabel="تصویر ثبت نشده"
                              />
                              <span><b>{String(norm(row, "name") ?? "—")}</b><small>شناسه {Number(norm(row, "vehicleMakeId") ?? 0).toLocaleString("fa-IR")}</small></span>
                            </div>
                          ) : column.render === "vehicle-model" ? (
                            <div className="vehicle-model-identity">
                              <AdminImage
                                className="thumb"
                                src={resolveImageUrl(norm(row, "imageUrl"))}
                                alt={String(norm(row, "name") ?? "تصویر مدل خودرو")}
                                fallbackLabel="تصویر خودرو ثبت نشده"
                              />
                              <span><b>{String(norm(row, "name") ?? "—")}</b><small>شناسه {Number(norm(row, "vehicleModelId") ?? 0).toLocaleString("fa-IR")}</small></span>
                            </div>
                          ) : column.render === "vehicle-make" ? (
                            vehicleMakeOptions.find(
                              (option) => Number(option.value) === Number(norm(row, column.key)),
                            )?.label ?? (norm(row, column.key) ? `خودروساز #${norm(row, column.key)}` : "—")
                          ) : column.render === "vehicles" ? (
                            Array.isArray(norm(row, column.key)) &&
                            norm(row, column.key).length ? (
                              <div className="product-vehicle-cell">
                                {norm(row, column.key).map(
                                  (
                                    vehicle: AnyRecord,
                                    vehicleIndex: number,
                                  ) => (
                                    <span
                                      key={`${norm(vehicle, "vehicleModelId") ?? vehicleIndex}`}
                                    >
                                      {norm(vehicle, "vehicleMakeName")}{" "}
                                      {norm(vehicle, "vehicleModelName") ??
                                        norm(vehicle, "name")}
                                    </span>
                                  ),
                                )}
                              </div>
                            ) : (
                              "—"
                            )
                          ) : isVehicleMake && column.render === "count" ? (
                            <Link
                              className="vehicle-model-count-link"
                              href={`/admin/vehiclesModels?vehicleMakeId=${encodeURIComponent(String(rowId))}`}
                              onClick={(event) => event.stopPropagation()}
                              aria-label={`مشاهده ${Number(norm(row, column.key) ?? 0).toLocaleString("fa-IR")} مدل ${String(norm(row, "name") ?? "خودرو")}`}
                            >{format(norm(row, column.key), column.render)}</Link>
                          ) : (
                            format(
                              norm(row, column.key),
                              column.render,
                              String(
                                norm(row, "name") ??
                                  norm(row, "productName") ??
                                  norm(row, "title") ??
                                  column.label,
                              ),
                            )
                          )}
                        </td>
                      ))}
                      <td
                        className="actions"
                        data-label="عملیات"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {isVehicleCatalog ? <>
                          <button type="button" aria-label={`مشاهده ${String(norm(row, "name") ?? editorSingular)}`} title="مشاهده" onClick={() => void openDetails(row)}><Eye size={16}/></button>
                          {config.update && <button type="button" aria-label={`ویرایش ${String(norm(row, "name") ?? editorSingular)}`} title="ویرایش" onClick={() => void openEdit(row)}><Pencil size={16}/></button>}
                          {config.delete && <button type="button" className="danger-link" aria-label={`حذف ${String(norm(row, "name") ?? editorSingular)}`} title="حذف" onClick={() => void remove(row)}><Trash2 size={16}/></button>}
                        </> : <>
                        <button
                          type="button"
                          onClick={() => void openDetails(row)}
                        >
                          جزئیات
                        </button>
                        {!config.readOnly && config.update && (
                          <button
                            type="button"
                            onClick={() => void openEdit(row)}
                          >
                            ویرایش
                          </button>
                        )}
                        {config.delete && (
                          <button
                            type="button"
                            className="danger-link"
                            onClick={() => void remove(row)}
                          >
                            حذف
                          </button>
                        )}
                        </>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!isCatalogList && ((serverPaged && !categoryLocal) || filteredRows.length > pageSize) && (
        <div className="pagination">
          <PageSizePicker value={pageSize} values={[25, 50, 100]}
            onChange={size => { setPage(1); setPageSize(size); }} />
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            قبلی
          </button>
          <span>صفحه {page.toLocaleString("fa-IR")}</span>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => setPage((current) => current + 1)}
          >
            بعدی
          </button>
        </div>
      )}
      {isCatalogList && productPageCount > 1 && <nav className={catalogStyles.pages} aria-label={"صفحه‌بندی " + config.title}>
        <button type="button" disabled={page === 1 || listLoading} onClick={() => setPage(page - 1)}>قبلی</button>
        {productPages.map((number, index) => <Fragment key={number}>
          {index > 0 && number - productPages[index - 1] > 1 && <span aria-hidden="true">…</span>}
          <button type="button" disabled={listLoading} aria-current={page === number ? "page" : undefined}
            aria-label={"صفحه " + number.toLocaleString("fa-IR")} onClick={() => setPage(number)}>{number.toLocaleString("fa-IR")}</button>
        </Fragment>)}
        <button type="button" disabled={page >= productPageCount || listLoading} onClick={() => setPage(page + 1)}>بعدی</button>
      </nav>}
    </div>
      {modal && (
        <div
          className="modal-layer"
          role="presentation"
          onMouseDown={() => closeModal()}
        >
          <div
            ref={modalRef}
            className={`modal resource-modal ${isProduct ? "catalog-editor " + editorStyles.editor : ""} ${config.key === "bundles" ? "bundle-editor" : ""} ${isReferenceList ? categoryStyles.editor : ""} ${(isDiscount || isBundle || isShippingMethod || isPaymentMethod) ? campaignStyles.editor : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="resource-modal-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="resource-modal-header">
              {isProduct ? <h2 id="resource-modal-title">{editing ? "ویرایش قطعه" : "افزودن قطعه"}</h2> :
                <div className="modal-heading">
                  <span className="modal-heading-icon"><Upload size={18} /></span>
                  <div><b id="resource-modal-title">{isReferenceList ? (editing ? "ویرایش " : "افزودن ") + editorSingular : editing ? "ویرایش " + config.singular : "ایجاد " + config.singular}</b>
                    {!isReferenceList && <span>فیلدهای ستاره‌دار الزامی هستند.</span>}</div>
                </div>}
              <button type="button" onClick={() => void closeModal()} aria-label="بستن" disabled={busy}>×</button>
            </header>
            <div
              className="resource-modal-body"
              inert={busy || undefined}
              onChangeCapture={() => {
                if (formValidationError) setFormValidationError("");
              }}
            >
              {formValidationError && (
                <div className="resource-validation-alert" role="alert">
                  <TriangleAlert size={18} aria-hidden="true" />
                  <span>{formValidationError}</span>
                </div>
              )}
              {isProduct && <ProductEditorNavigation active={activeProductTab} saved={Boolean(editing)} onChange={setActiveProductTab} />}
              {config.key === "categories" && editing && (
                <nav
                  className="product-edit-tabs"
                  aria-label="ویرایش دسته‌بندی"
                >
                  <button
                    type="button"
                    aria-pressed={activeProductTab === "details"}
                    className={activeProductTab === "details" ? "active" : ""}
                    onClick={() => setActiveProductTab("details")}
                  >
                    <span>اطلاعات دسته‌بندی</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeProductTab === "categoryProducts"}
                    className={
                      activeProductTab === "categoryProducts" ? "active" : ""
                    }
                    onClick={() => setActiveProductTab("categoryProducts")}
                  >
                    <span>محصولات</span>
                  </button>
                </nav>
              )}
              {isBundle && <div className={campaignStyles.layout}>
                <div className={campaignStyles.fields}>
                  {["title", "startDate", "endDate", "isActive"].map(key => {
                    const field = editorFields.find(item => item.key === key);
                    return field ? renderEditorField(key === "isActive" ? { ...field, label: "بسته فعال" } : field) : null;
                  })}
                </div>
                <BundleDraftItems items={form.items ?? []} onChange={items => setForm(current => ({ ...current, items }))} />
                <details><summary>توضیحات بسته</summary>
                  {editorFields.filter(field => field.key === "description").map(renderEditorField)}
                </details>
              </div>}
              {(isShippingMethod || isPaymentMethod) && <div className={campaignStyles.layout}>
                <div className={campaignStyles.fields}>
                  {(isShippingMethod
                    ? ["name", "code", "baseCost", "estimatedDeliveryDays", "maxWeightKg", "regionLimit"]
                    : ["name", "methodType", "displayOrder"]).map(key => {
                    const field = editorFields.find(item => item.key === key);
                    return field ? renderEditorField(field) : null;
                  })}
                </div>
                {editorFields.filter(field => field.key === "description" || field.key === "isActive").map(renderEditorField)}
                {isShippingMethod && <ShippingSummary cost={form.baseCost} days={form.estimatedDeliveryDays} weight={form.maxWeightKg} />}
                {isPaymentMethod && <PaymentConfiguration value={String(form.configurationJson ?? "")}
                  onChange={configurationJson => setForm(current => ({ ...current, configurationJson }))} />}
              </div>}
              {isDiscount && <div className={campaignStyles.layout}>
                <div className={campaignStyles.fields}>
                  {["title", "discountType", "discountValue", "startDate", "endDate", "minimumPurchaseAmount", "maxUsageCount"].map(key => {
                    const field = editorFields.find(item => item.key === key);
                    if (!field) return null;
                    return renderEditorField({ ...field, label: key === "title" ? "عنوان کمپین" : key === "maxUsageCount" ? "سقف استفاده" : field.label });
                  })}
                </div>
                {editorFields.filter(field => field.key === "productId").map(renderEditorField)}
                {editorFields.filter(field => field.key === "isActive").map(field => renderEditorField({ ...field, label: "کمپین فعال" }))}
                <details><summary>توضیحات کمپین</summary>
                  {editorFields.filter(field => field.key === "description").map(renderEditorField)}
                </details>
              </div>}
              {isProduct && activeProductTab === "details" && (
                <div className={"form-grid " + editorStyles.basics}>
                  {productBasicFields.map(key => {
                    const field = editorFields.find(item => item.key === key);
                    if (!field) return null;
                    const label = key === "productName" ? "نام قطعه" : key === "productCode" ? "کد قطعه" : field.label;
                    const placeholder = key === "productName" ? "مثلاً کارتل روغن موتور" : key === "productCode" ? "0012" : field.placeholder;
                    return renderEditorField({ ...field, label, placeholder });
                  })}
                  <div className={editorStyles.switches}>
                    {editorFields.filter(field => field.key === "isActive" || field.key === "isFeatured").map(renderEditorField)}
                  </div>
                </div>
              )}
              {isReferenceList && (!editing || activeProductTab === "details") && (
                <div className={"form-grid " + categoryStyles.formFields}>
                  {(isOrderStatus ? ["title", "code", "displayOrder", "isFinal", "description"]
                    : isTag ? ["name", "description"]
                    : isScopedSku ? ["skuCode", "skuName", "price", "stockQuantity", "isActive"]
                    : isCategory ? ["name", "parentCategoryId", "imageUrl", "displayOrder", "isActive", "description"]
                    : isBrand ? ["name", "countryOfOrigin", "websiteUrl", "logoUrl", "displayOrder", "isActive", "description"]
                    : isCategoryFeature ? ["categoryId", "featureId", "isMandatory", "isFilterable", "displayOrder", "isActive"]
                    : isFeatureOptions ? ["featureId", "name", "displayOrder", "isActive", "description"]
                    : ["name", "dataType", "unit", "optionNamesInput", "isMandatory", "isFilterable", "displayOrder", "isActive", "description"]).map(key => {
                    if (key === "optionNamesInput") return !editing && ["Select", "MultiSelect"].includes(String(form.dataType)) &&
                      <label key={key}><span>گزینه‌ها با ویرگول</span><input value={String(form.optionNamesInput ?? "")}
                        placeholder="مثلاً جلو، عقب" onChange={event => setForm(current => ({ ...current, optionNamesInput: event.target.value }))} /></label>;
                    const field = editorFields.find(item => item.key === key);
                    return field ? renderEditorField(isBrand && key === "logoUrl" ? { ...field, label: "تصویر" } : field) : null;
                  })}
                </div>
              )}
              {!isProduct && !isReferenceList && !isDiscount && !isBundle && !isShippingMethod && !isPaymentMethod && (!editing || activeProductTab === "details") && (
                <section className="form-section">
                  <div className="form-section-heading">
                    <div><b>اطلاعات اصلی</b><span>فیلدهای ستاره‌دار الزامی هستند.</span></div>
                    <span className="required-hint">* الزامی</span>
                  </div>
                  <div className="form-grid">
                    {isScopedMedia && <CatalogDropdown label="اتصال به" placeholder="انتخاب محل اتصال" value={String(form.mediaScope ?? "product")}
                      options={[{ value: "product", label: "کل قطعه" }, { value: "sku", label: "تنوع مشخص" }]}
                      onChange={value => setForm(current => ({ ...current, mediaScope: value, skuId: "" }))} />}
                    {editorFields.map(field => renderEditorField(isScopedMedia
                      ? { ...field, label: ({ mediaUrl: form.mediaType === "Image" ? "فایل رسانه" : "آدرس رسانه", altText: "متن جایگزین", caption: "توضیح", isActive: "نمایش در گالری" } as Record<string, string>)[field.key] ?? field.label }
                      : field))}
                  </div>
                </section>
              )}
              {config.key === "categories" &&
                editing &&
                activeProductTab === "categoryProducts" && (
                  <CategoryProductsManager
                    categoryId={Number(idOf(editing))}
                    categoryName={String(norm(editing, "name") ?? "دسته‌بندی")}
                  />
                )}
              {isProduct && activeProductTab === "description" && (
                <section className={editorStyles.description}>
                  <div className="form-grid">
                    {editorFields.filter(field => ["shortDescription", "fullDescription"].includes(field.key)).map(renderEditorField)}
                  </div>
                  <details className={editorStyles.preview}>
                    <summary>پیش‌نمایش</summary>
                    {String(form.shortDescription ?? "").trim() && <p>{String(form.shortDescription)}</p>}
                    {String(form.fullDescription ?? "").trim() && <p>{String(form.fullDescription)}</p>}
                    {!String(form.shortDescription ?? "").trim() && !String(form.fullDescription ?? "").trim() && <p>هنوز توضیحی وارد نشده است.</p>}
                  </details>
                </section>
              )}
              {isProduct && activeProductTab === "vehicles" && (
                <ProductVehicleModelPicker options={vehicleModelOptions} selected={vehicleModelIds}
                  loading={vehicleModelsLoading} onChange={setVehicleModelIds} />
              )}
              {isProduct && editing && (
                <div hidden={activeProductTab !== "images"}>
                  <div className="product-edit-tab-panel">
                    <ProductEditorGallery
                      key={String(idOf(editing))}
                      productId={Number(idOf(editing))}
                      images={toGalleryImages(productImages)}
                      loading={imagesLoading}
                      error={imagesError}
                      busy={busy}
                      onBusy={setBusy}
                      onDirty={setGalleryDirty}
                      readImages={async () => toGalleryImages(await refreshProductImages(idOf(editing)))}
                      uploadImage={uploadProductImage}
                      onSetMain={id => {
                        const image = productImages.find(row => galleryImageId(row) === id);
                        if (image) void setProductImageMain(image);
                      }}
                      onDelete={id => {
                        const image = productImages.find(row => galleryImageId(row) === id);
                        if (image) void deleteProductImage(image);
                      }}
                    />
                  </div>
                </div>
              )}
              {config.key === "products" &&
                editing &&
                activeProductTab === "features" && (
                  <div className="product-edit-tab-panel">
                    <ProductFeaturesEditor productId={Number(idOf(editing))} />
                  </div>
                )}
            </div>
            {isProduct ? <footer className={editorStyles.footer}>
              <div className={editorStyles.footerInfo}>
                <span>{editing ? "شناسه " + Number(idOf(editing)).toLocaleString("fa-IR") : "برای فعال شدن گالری، ابتدا ذخیره کنید."}</span>
                {hasUnsavedChanges && <span className={editorStyles.dirty}>تغییرات ذخیره نشده‌اند</span>}
              </div>
              <div className={editorStyles.footerActions}>
                {editing && !busy ? <Link className="ghost" href={"/admin/productTools?productId=" + idOf(editing)}>ابزارهای محصول</Link>
                  : <button type="button" className="ghost" disabled>ابزارهای محصول</button>}
                <button type="button" className="ghost" aria-keyshortcuts="Control+S" disabled={busy} onClick={() => void save(true)}>ذخیره و ادامه ویرایش</button>
                <button type="button" className="primary" disabled={busy} onClick={() => void save(false)}>
                  {busy ? "در حال ذخیره…" : editing ? "ذخیره تغییرات" : "ثبت قطعه"}
                </button>
              </div>
            </footer> : <footer>
              {hasUnsavedChanges && <div className="resource-unsaved-note"><TriangleAlert size={16} /><span>تغییرات هنوز ذخیره نشده‌اند</span></div>}
              <button type="button" className="ghost" disabled={busy} onClick={() => void closeModal()}>{hasUnsavedChanges || isDiscount || isBundle || isShippingMethod || isPaymentMethod ? "انصراف" : "بستن"}</button>
                <button type="button" className="primary" disabled={busy} aria-keyshortcuts="Control+S" onClick={() => void save()}>
                  {busy ? "در حال ذخیره…" : isReferenceList ? "ذخیره" : isBundle ? "ذخیره بسته" : editing ? "ذخیره تغییرات" : isScopedMedia ? "ثبت رسانه" : isDiscount ? "ثبت تخفیف" : "ایجاد " + config.singular}
                </button>
            </footer>}
          </div>
        </div>
      )}
      {selected && (
        <div
          className="drawer-layer"
          role="presentation"
          onMouseDown={closeDetails}
        >
          <aside
            ref={drawerRef}
            className={`drawer ${isProduct ? "product-detail-drawer " + editorStyles.drawer : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="resource-drawer-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <b id="resource-drawer-title">
                  {isProduct
                    ? "جزئیات قطعه"
                    : `جزئیات ${config.singular}`}
                </b>
                {!isProduct && <span>شناسه: {String(idOf(selected) ?? "—")}</span>}
              </div>
              <div className="drawer-header-actions">
                {!isProduct && !config.readOnly && config.update && (
                  <button
                    type="button"
                    className="drawer-edit-action"
                    onClick={() => {
                      const record = selected;
                      closeDetails();
                      void openEdit(record);
                    }}
                    aria-label={`ویرایش ${config.singular}`}
                  >
                    <Pencil size={15} />
                    <span>ویرایش</span>
                  </button>
                )}
                <button type="button" onClick={closeDetails} aria-label="بستن">
                  ×
                </button>
              </div>
            </header>
            {isProduct ? <>
              <div className="product-detail-drawer-body">
                {detailLoading && (
                  <div className="loading detail-loading">
                    <i />
                    <span>در حال دریافت جزئیات و تصاویر محصول...</span>
                  </div>
                )}
                {detailError && (
                  <div className="product-detail-warning" role="status">
                    <span>{detailError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (selected) void openDetails(selected);
                      }}
                      disabled={detailLoading}
                    >
                      تلاش دوباره
                    </button>
                  </div>
                )}
                <ProductDetailsPanel
                  key={String(idOf(selected))}
                  product={selected}
                />
              </div>
              <footer className={editorStyles.drawerFooter}>
                <Link className="ghost" href={"/admin/productTools?productId=" + idOf(selected)}>ابزارهای محصول</Link>
                <button type="button" className="primary" disabled={detailLoading} onClick={() => {
                  const record = selected;
                  closeDetails();
                  void openEdit(record);
                }}>ویرایش قطعه</button>
              </footer>
            </> : config.key === "categories" ? (
              <CategoryDetailsPanel
                category={selected}
                categories={categories}
              />
            ) : config.key === "bundles" ? (
              <div className="bundle-details-panel">
                <ResourceDetailsPanel record={selected} config={config} />
                <BundleItemsManager key={`bundle-details-${idOf(selected)}`} bundleId={Number(idOf(selected))} readOnly />
              </div>
            ) : (
              <ResourceDetailsPanel record={selected} config={config} />
            )}
          </aside>
        </div>
      )}
    </>
  );
}
