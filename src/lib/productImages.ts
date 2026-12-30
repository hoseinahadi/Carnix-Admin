import { API_BASE, api, unwrapData, unwrapList } from './api';

type AnyRecord = Record<string, any>;

export type GalleryImage = {
  id: number;
  url: string;
  src: string;
  title: string;
  altText: string;
  isMain: boolean;
  order: number;
  imageType?: string;
};

export function norm(obj: AnyRecord | null | undefined, key: string) {
  if (!obj) return undefined;
  if (obj[key] !== undefined) return obj[key];
  const match = Object.keys(obj).find(
    (name) => name.toLowerCase() === key.toLowerCase(),
  );
  return match ? obj[match] : undefined;
}

export function resolveImageUrl(value: any) {
  if (typeof value !== "string" || !value.trim()) return "";
  const url = value.trim();
  if (/^(data:|blob:|https?:\/\/)/i.test(url)) return url;
  return `${API_BASE}/${url.replace(/^\/+/, "")}`;
}

export function productImageList(product: AnyRecord) {
  const images = norm(product, "images");
  return (Array.isArray(images) ? images : [])
    .map((image: AnyRecord) => ({
      ...image,
      imageUrl: norm(image, "imageUrl") ?? norm(image, "mediaUrl") ?? "",
      isMain: Boolean(norm(image, "isMain") ?? norm(image, "isPrimary")),
      displayOrder: Number(norm(image, "displayOrder") ?? 0),
    }))
    .filter((image: AnyRecord) => image.imageUrl)
    .sort(
      (a: AnyRecord, b: AnyRecord) =>
        Number(b.isMain) - Number(a.isMain) || a.displayOrder - b.displayOrder,
    );
}

export const galleryImageId = (image: AnyRecord) => Number(norm(image, "productImageId") ?? norm(image, "imageId"));
export function toGalleryImages(images: AnyRecord[]): GalleryImage[] {
  return images.flatMap(image => {
    const id = galleryImageId(image);
    const url = String(norm(image, "imageUrl") ?? "");
    if (!Number.isSafeInteger(id) || id <= 0 || !url) return [];
    return [{
      id, url, src: resolveImageUrl(url),
      title: String(norm(image, "title") ?? ""),
      altText: String(norm(image, "altText") ?? ""),
      isMain: Boolean(norm(image, "isMain") ?? norm(image, "isPrimary")),
      order: Number(norm(image, "displayOrder") ?? 0),
      imageType: norm(image, "imageType"),
    }];
  });
}

export async function uploadProductImage(file: File, productId: string | number) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("MediaType", "Image");
  formData.append("ProductId", String(productId));
  formData.append("Caption", file.name);
  formData.append("AltText", file.name);
  formData.append("DisplayOrder", "0");
  formData.append("IsPrimary", "false");
  formData.append("IsActive", "true");
  const uploadResponse: AnyRecord = await api("api/product-medias/upload", {
    method: "POST",
    formData,
  });
  const uploaded = unwrapData(uploadResponse);
  const media = norm(uploaded, "media") ?? norm(uploadResponse, "media");
  const mediaUrl =
    norm(uploaded, "mediaUrl") ??
    norm(media, "mediaUrl") ??
    norm(uploadResponse, "mediaUrl");
  if (!mediaUrl)
    throw new Error("تصویر بارگذاری شد ولی آدرس فایل از سرور دریافت نشد.");
  return String(mediaUrl);
}

export async function fetchProductImages(productId: string | number) {
  const response = await api(`api/product-images/get-by-product/${productId}`);
  return productImageList({ images: unwrapList(unwrapData(response)) });
}

export async function updateProductImage(
  productId: number,
  image: AnyRecord,
  isMain: boolean,
) {
  const imageId = Number(
    norm(image, "productImageId") ?? norm(image, "imageId"),
  );
  if (!imageId) throw new Error("شناسهٔ تصویر معتبر نیست.");
  await api(`api/product-images/update/${imageId}`, {
    method: "PUT",
    body: {
      productImageId: imageId,
      productId,
      imageUrl: norm(image, "imageUrl"),
      title: norm(image, "title") ?? "",
      altText: norm(image, "altText") ?? "",
      isMain,
      displayOrder: Number(norm(image, "displayOrder") ?? 0),
      imageType: norm(image, "imageType") ?? (isMain ? "Main" : "Gallery"),
    },
  });
}
