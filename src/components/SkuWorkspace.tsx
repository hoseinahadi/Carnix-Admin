'use client';

import { resources } from '@/lib/resources';
import { ResourceManager } from './ResourceManager';
import { ProductSelection, type ProductHit } from './ProductSelection';
import { ProductScopeHeader } from './ProductScopeHeader';

function SelectedSkuProduct({ product, onChange }: { product: ProductHit; onChange: () => void }) {
  const { productId } = product;
  return <>
    <ProductScopeHeader product={product} onChange={onChange} />
    <ResourceManager config={resources.skus} scopeProductId={productId} />
  </>;
}

export function SkuWorkspace() {
  return <ProductSelection title="تنوع و SKU">
    {(product, clearProduct) => <SelectedSkuProduct key={product.productId} product={product} onChange={clearProduct} />}
  </ProductSelection>;
}
