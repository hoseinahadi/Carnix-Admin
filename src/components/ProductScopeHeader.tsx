'use client';

import { useEffect, useState } from 'react';
import { api, unwrapData } from '@/lib/api';
import type { ProductHit } from './ProductSelection';
import styles from './FeatureValuesWorkspace.module.css';

export function ProductScopeHeader({ product, onChange, disabled }: {
  product: ProductHit;
  onChange: () => void;
  disabled?: boolean;
}) {
  const { productId } = product;
  const [details, setDetails] = useState<{ brandName?: string; categoryName?: string; parentCategoryName?: string; isActive?: boolean }>();
  useEffect(() => {
    const request = new AbortController();
    void api(`api/Product/${productId}`, { signal: request.signal }).then(response => {
      const data = unwrapData(response);
      if (!request.signal.aborted) setDetails(data?.mainResults ?? data);
    }).catch(() => {});
    return () => request.abort();
  }, [productId]);

  return <section className={'card ' + styles.product} aria-label="قطعه انتخاب‌شده">
    <header><h2>{product.productName}</h2><button type="button" className="ghost" disabled={disabled} onClick={onChange}>تغییر قطعه</button></header>
    <div className={styles.metadata}>
      <bdi>{product.productCode || productId}</bdi>
      {details?.brandName && <span>{details.brandName}</span>}
      {details?.categoryName && <span>{[details.parentCategoryName, details.categoryName].filter(Boolean).join(' / ')}</span>}
      {typeof details?.isActive === 'boolean' && <span data-active={details.isActive}>{details.isActive ? 'فعال' : 'غیرفعال'}</span>}
    </div>
  </section>;
}
