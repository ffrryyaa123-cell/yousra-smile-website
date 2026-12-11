import React, { useEffect, useMemo, useState } from 'react';
import { optimizedImageSrcSet, optimizedImageUrl } from '../utils/imageUrl';

interface ProductImageProps {
  /** Main product image. */
  src?: string;
  /** Other images of the same product, tried in order if the main one fails. */
  fallbacks?: string[];
  alt: string;
  className?: string;
  sizes?: string;
  width?: number;
}

const PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#1e1b2e"/><text x="100" y="108" font-size="14" text-anchor="middle" fill="#a78bfa" font-family="sans-serif">Yousra Smile</text></svg>'
  );

/**
 * Shows a product image and never leaves a blank card:
 * 1) optimized URL  ->  2) original URL (if the resizing service fails)
 * 3) the product's other images  ->  4) a neutral placeholder.
 */
export const ProductImage: React.FC<ProductImageProps> = ({ src, fallbacks = [], alt, className, sizes, width = 720 }) => {
  const candidates = useMemo(
    () => Array.from(new Set([src, ...fallbacks].filter((v): v is string => !!v))),
    [src, fallbacks.join('|')]
  );
  const [index, setIndex] = useState(0);
  const [useOriginal, setUseOriginal] = useState(false);

  useEffect(() => {
    setIndex(0);
    setUseOriginal(false);
  }, [candidates.join('|')]);

  const current = candidates[index];
  if (!current) return <img src={PLACEHOLDER} alt={alt} className={className} />;

  const handleError = () => {
    if (!useOriginal && optimizedImageUrl(current, width) !== current) {
      setUseOriginal(true);
      return;
    }
    setUseOriginal(false);
    setIndex(i => i + 1);
  };

  return (
    <img
      key={`${index}-${useOriginal}`}
      src={useOriginal ? current : optimizedImageUrl(current, width)}
      srcSet={useOriginal ? undefined : optimizedImageSrcSet(current)}
      sizes={sizes}
      loading="lazy"
      decoding="async"
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={handleError}
    />
  );
};
