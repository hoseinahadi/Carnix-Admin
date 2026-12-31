'use client';

import { useEffect, useState } from 'react';
import { api, unwrapData } from '@/lib/api';
import { AdminImage } from './AdminImage';
import { fetchProductImages, productImageList, resolveImageUrl } from '@/lib/productImages';
import type { ProductHit } from './ProductSelection';
import styles from './FeatureValuesWorkspace.module.css';

export function ProductScopeHeader({ product, onChange, disabled }: {
  product: ProductHit;
  onChange: () => void;
  disabled?: boolean;
}) {
  const { productId } = product;
  const [details, setDetails] = useState<{ brandName?: string; categoryName?: string; parentCategoryName?: string; isActive?: boolean; imageUrl?: string }>();
  useEffect(() => {
    const request = new AbortController();
    void api(`api/Product/${productId}`, { signal: request.signal }).then(async response => {
      const data = unwrapData(response);
      const record = data?.mainResults ?? data;
      let imageUrl = resolveImageUrl(record?.mainImageUrl ?? record?.imageUrl ?? productImageList(record ?? {})[0]?.imageUrl);
      if (!imageUrl && !request.signal.aborted) {
        try { imageUrl = resolveImageUrl((await fetchProductImages(productId))[0]?.imageUrl); }
        catch { /* Keep the product identity visible when its optional image is unavailable. */ }
      }
      if (!request.signal.aborted) setDetails({ ...record, imageUrl });
    }).catch(() => {});
    return () => request.abort();
  }, [productId]);

  return <section className={'card ' + styles.product} aria-label="قطعه انتخاب‌شده">
    <header>
      <div className={styles.productIdentity}>
        <AdminImage className={styles.productImage} src={details?.imageUrl ?? ''} alt={`تصویر ${product.productName}`} loading="eager" />
        <div className={styles.productCopy}>
          <h2>{product.productName}</h2>
          <div className={styles.metadata}>
            <bdi>{product.productCode || productId}</bdi>
            {details?.brandName && <span>{details.brandName}</span>}
            {details?.categoryName && <span>{[details.parentCategoryName, details.categoryName].filter(Boolean).join(' / ')}</span>}
            {typeof details?.isActive === 'boolean' && <span data-active={details.isActive}>{details.isActive ? 'فعال' : 'غیرفعال'}</span>}
          </div>
        </div>
      </div>
      <button type="button" className="ghost" disabled={disabled} onClick={onChange}>تغییر قطعه</button>
    </header>
  </section>;
}
