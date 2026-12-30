'use client';

import { useState } from 'react';
import { ImageOff } from 'lucide-react';

type AdminImageProps = {
  src: string;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fallbackLabel?: string;
};

/** Keeps broken catalog media visible as a deliberate placeholder instead of an empty tile. */
export function AdminImage({
  src,
  alt,
  className,
  loading = 'lazy',
  fallbackLabel = 'تصویر در دسترس نیست',
}: AdminImageProps) {
  const [failedSource, setFailedSource] = useState('');
  const unavailable = !src || failedSource === src;

  if (unavailable) {
    return (
      <span
        className={`admin-fallback-image${className ? ` ${className}` : ''}`}
        role={alt ? 'img' : undefined}
        aria-label={alt ? `${alt}؛ ${fallbackLabel}` : undefined}
        aria-hidden={alt ? undefined : true}
      >
        <ImageOff size={22} aria-hidden="true" />
      </span>
    );
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      onError={() => setFailedSource(src)}
    />
  );
}
