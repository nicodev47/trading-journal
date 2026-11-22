import { useEffect, useRef, useState } from 'react';
import { useReview } from '@/contexts/review-context';
import { AnnotationLayer } from './annotation-layer';

interface ImageReviewOverlayProps {
  tradeId: string;
  /** The image as stored on the trade (link or asset://). */
  imageUrl: string;
}

/** Sits on top of an image and shows the reviewer's drawings right there; clicks pass through to the image. */
export function ImageReviewOverlay({ tradeId, imageUrl }: ImageReviewOverlayProps) {
  const review = useReview();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const layerRef = useRef<HTMLDivElement>(null);
  const shapes = review?.reviews[tradeId]?.annotations[imageUrl] ?? [];

  useEffect(() => {
    const element = layerRef.current;

    if (!element) return;

    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(measure);

    measure();
    observer.observe(element);

    return () => observer.disconnect();
  }, [review, shapes.length]);

  if (!review || shapes.length === 0) return null;

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0">
        {size.width > 0 && (
          <svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} className="absolute inset-0" aria-hidden="true">
            <AnnotationLayer shapes={shapes} width={size.width} height={size.height} />
          </svg>
        )}
    </div>
  );
}
