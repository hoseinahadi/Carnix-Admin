'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fetchProductImages, galleryImageId, norm, toGalleryImages, updateProductImage, uploadProductImage } from '@/lib/productImages';
import { resources } from '@/lib/resources';
import { useAdminNavigationConfirmation, useAdminUnsavedChanges } from './AdminUnsavedChanges';
import { useConfirm } from './ConfirmProvider';
import { ProductEditorGallery } from './ProductEditorGallery';
import { ProductPlaybackEditor } from './ProductPlaybackEditor';
import { ProductScopeHeader } from './ProductScopeHeader';
import { ProductSelection, type ProductHit } from './ProductSelection';
import { ResourceManager } from './ResourceManager';
import { useToast } from './Toast';
import styles from './CategoryCatalog.module.css';

const sections = [
  ['images', 'گالری'],
  ['media', 'فایل و رسانه'],
  ['videos', 'ویدیوها'],
  ['views360', 'نمای ۳۶۰ درجه'],
] as const;
type AssetSection = typeof sections[number][0];

function ProductGallery({ productId, busy, dirty, onBusy, onDirty }: {
  productId: number;
  busy: boolean;
  dirty: boolean;
  onBusy: (busy: boolean) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const { confirm } = useConfirm();
  const { show } = useToast();
  const [records, setRecords] = useState<Awaited<ReturnType<typeof fetchProductImages>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const operation = useRef(false);
  useAdminUnsavedChanges('product-asset-gallery', dirty || busy, 'گالری تصاویر قطعه');

  const read = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true); setError('');
    try {
      const images = await fetchProductImages(productId);
      if (request === latest.current) setRecords(images);
      return toGalleryImages(images);
    } catch (cause) {
      if (request === latest.current) setError(cause instanceof Error ? cause.message : 'خواندن گالری ناموفق بود.');
      throw cause;
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void read().catch(() => undefined);
    return () => { ++latest.current; };
  }, [read]);

  async function changeImage(id: number, action: 'main' | 'delete') {
    const image = records.find(row => galleryImageId(row) === id);
    if (!image || busy || operation.current) return;
    operation.current = true;
    onBusy(true);
    try {
      if (action === 'main') {
        await updateProductImage(productId, image, true);
        await read();
        show('تصویر اصلی محصول تغییر کرد.');
        return;
      }
      if (!(await confirm({ title: 'حذف تصویر', message: 'این تصویر از گالری محصول حذف شود؟', confirmLabel: 'حذف تصویر', danger: true }))) return;
      await api(`api/product-images/delete/${id}`, { method: 'DELETE' });
      const remaining = await read();
      if (norm(image, 'isMain') && remaining[0] && !remaining.some(row => row.isMain)) {
        const first = remaining[0];
        await updateProductImage(productId, {
          productImageId: first.id, imageUrl: first.url, title: first.title, altText: first.altText,
          imageType: first.imageType, displayOrder: first.order,
        }, true);
        await read();
      }
      show('تصویر از گالری حذف شد.');
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'عملیات گالری ناموفق بود.', 'error');
    } finally {
      operation.current = false;
      onBusy(false);
    }
  }

  return <ProductEditorGallery standalone productId={productId} images={toGalleryImages(records)}
    loading={loading} error={error} busy={busy} onBusy={onBusy} onDirty={onDirty}
    readImages={read} uploadImage={uploadProductImage}
    onSetMain={id => void changeImage(id, 'main')} onDelete={id => void changeImage(id, 'delete')} />;
}

function SelectedAssets({ section, product, onChange }: { section: AssetSection; product: ProductHit; onChange: () => void }) {
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [galleryDirty, setGalleryDirty] = useState(false);
  const [playbackBusy, setPlaybackBusy] = useState(false);
  const confirmNavigation = useAdminNavigationConfirmation();
  const { productId } = product;
  const config = useMemo(() => {
    const base = resources.media;
    const path = `api/product-medias/manage-by-product/${productId}`;
    return { ...base, list: { ...base.list, path }, update: { method: 'PUT' as const, path: `${path}/{id}` } };
  }, [productId]);
  return <>
    <ProductScopeHeader product={product} disabled={galleryBusy || playbackBusy} onChange={() => {
      void confirmNavigation().then(ok => { if (ok) onChange(); });
    }} />
    <nav className={styles.localTabs} aria-label="رسانه‌های محصول">
      {sections.map(([key, label]) => <Link key={key} href={`/admin/${key}?productId=${productId}`}
        aria-current={key === section ? 'page' : undefined}>{label}</Link>)}
    </nav>
    {section === 'images' ? <ProductGallery key={productId} productId={productId} busy={galleryBusy} dirty={galleryDirty}
      onBusy={setGalleryBusy} onDirty={setGalleryDirty} />
      : section === 'media' ? <ResourceManager key={productId} config={config} scopeProductId={productId} />
      : <ProductPlaybackEditor section={section} productId={productId} onBusy={setPlaybackBusy} />}
  </>;
}

export function ProductAssetsWorkspace({ section }: { section: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const selected = sections.find(([key]) => section === key) ?? sections[0];
  const productId = Number(search.get('productId'));
  return <ProductSelection title={selected[1]} initialProductId={Number.isSafeInteger(productId) && productId > 0 ? productId : undefined}
    onClear={() => router.replace(`/admin/${selected[0]}`)}>
    {(product, clearProduct) => <SelectedAssets key={`${selected[0]}:${product.productId}`} section={selected[0]} product={product} onChange={clearProduct} />}
  </ProductSelection>;
}
