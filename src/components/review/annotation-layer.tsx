import type { AnnotationShape } from '@/lib/types/trade';
import { ARROW_HEAD, DEFAULT_STROKE, MARKER_RADIUS, REFERENCE_WIDTH, TEXT_FONT, arrowHeadPoints, getHandles, getShapeBounds } from './annotation-geometry';

interface AnnotationLayerProps {
  shapes: AnnotationShape[];
  /** Size of the image on screen, in pixels: shapes are stored relative to it. */
  width: number;
  height: number;
  selectedId?: string | null;
}

const HANDLE_SIZE = 10;

/**
 * Draws the annotations of an image as SVG, scaled to the size it has on screen: text, line thickness and
 * markers grow and shrink with the image, so a drawing looks the same at any zoom or size.
 */
export function AnnotationLayer({ shapes, width, height, selectedId }: AnnotationLayerProps) {
  const unit = width / REFERENCE_WIDTH;
  const px = (x: number) => x * width;
  const py = (y: number) => y * height;
  const selected = shapes.find(shape => shape.id === selectedId);

  return (
    <>
      {shapes.map(shape => {
        const stroke = (shape.width ?? DEFAULT_STROKE) * unit;
        const size = shape.size ?? 1;
        const common = { stroke: shape.color, strokeWidth: stroke, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
        let drawing;

        switch (shape.kind) {
          case 'pen':
            drawing = <polyline {...common} points={shape.points.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')} />;
            break;
          case 'arrow': {
            // The head follows the thickness both ways, so a thin arrow drawn while zoomed in gets a small head too.
            const size = ARROW_HEAD * unit * (stroke / (DEFAULT_STROKE * unit)) ** 0.6;
            const head = arrowHeadPoints(px(shape.x1), py(shape.y1), px(shape.x2), py(shape.y2), size);
            // The shaft stops inside the head, so its round end never sticks out past the point.
            const angle = Math.atan2(py(shape.y2) - py(shape.y1), px(shape.x2) - px(shape.x1));
            const length = Math.hypot(px(shape.x2) - px(shape.x1), py(shape.y2) - py(shape.y1));
            const cut = Math.min(length, size * 0.7);

            drawing = (
              <>
                <line
                  {...common}
                  x1={px(shape.x1)}
                  y1={py(shape.y1)}
                  x2={px(shape.x2) - cut * Math.cos(angle)}
                  y2={py(shape.y2) - cut * Math.sin(angle)}
                />
                <polygon points={head.map(([x, y]) => `${x},${y}`).join(' ')} fill={shape.color} stroke={shape.color} strokeWidth={1} strokeLinejoin="round" />
              </>
            );
            break;
          }
          case 'line':
            drawing = <line {...common} x1={px(shape.x1)} y1={py(shape.y1)} x2={px(shape.x2)} y2={py(shape.y2)} />;
            break;
          case 'rect':
            drawing = <rect {...common} x={px(shape.x)} y={py(shape.y)} width={shape.w * width} height={shape.h * height} rx={3 * unit} />;
            break;
          case 'text':
            drawing = (
              <text
                x={px(shape.x)}
                y={py(shape.y)}
                fill={shape.color}
                fontSize={TEXT_FONT * unit * size}
                fontWeight={700}
                fontFamily="Inter, system-ui, sans-serif"
                stroke="rgba(0,0,0,0.75)"
                strokeWidth={4 * unit * size}
                paintOrder="stroke"
                dominantBaseline="middle"
              >
                {shape.text}
              </text>
            );
            break;
          case 'marker': {
            const radius = MARKER_RADIUS * unit * size;

            drawing = (
              <>
                <circle cx={px(shape.x)} cy={py(shape.y)} r={radius} fill={shape.color} stroke="rgba(0,0,0,0.6)" strokeWidth={1.5 * unit} />
                <text
                  x={px(shape.x)}
                  y={py(shape.y)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={radius * 1.1}
                  fontWeight={800}
                  fontFamily="Inter, system-ui, sans-serif"
                  fill="#0a0a0b"
                >
                  {shape.n}
                </text>
              </>
            );
            break;
          }
        }

        return <g key={shape.id}>{drawing}</g>;
      })}

      {selected && width > 0 && height > 0 && (
        <g pointerEvents="none">
          {(() => {
            const box = getShapeBounds(selected, width / height);
            const pad = 4;

            return (
              <rect
                x={px(box.x) - pad}
                y={py(box.y) - pad}
                width={box.w * width + pad * 2}
                height={box.h * height + pad * 2}
                fill="none"
                stroke="#0a84ff"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            );
          })()}
          {getHandles(selected, width / height).map(handle => (
            <rect
              key={handle.id}
              data-handle={handle.id}
              x={px(handle.x) - HANDLE_SIZE / 2}
              y={py(handle.y) - HANDLE_SIZE / 2}
              width={HANDLE_SIZE}
              height={HANDLE_SIZE}
              rx={2}
              fill="#ffffff"
              stroke="#0a84ff"
              strokeWidth={2}
            />
          ))}
        </g>
      )}
    </>
  );
}
