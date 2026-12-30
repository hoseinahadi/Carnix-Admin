'use client';

import { ProductFeaturesEditor } from './ProductFeaturesEditor';
import { ProductSelection } from './ProductSelection';

export function FeatureValuesWorkspace() {
  return <ProductSelection title="مقادیر محصول">
    {(product, clearProduct) => <ProductFeaturesEditor key={product.productId} productId={product.productId}
      productLabel={product} onChangeProduct={clearProduct} />}
  </ProductSelection>;
}
