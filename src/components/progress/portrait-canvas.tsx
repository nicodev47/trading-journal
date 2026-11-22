'use client';

import { useCallback, useEffect, useRef } from 'react';

const WIDTH = 640;
const HEIGHT = 700;
const BAND = 4; // a scan line is moved as one piece
const DURATION = 1000;
const INTRO = 1600;
const INK = 215;

const noise = new Float32Array(WIDTH * HEIGHT);

for (let i = 0; i < noise.length; i++) noise[i] = Math.random();

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** The alpha of a line-drawn portrait, centred on a WIDTH x HEIGHT frame. */
async function loadAlpha(src: string): Promise<Uint8Array> {
  const image = new Image();

  image.src = src;
  await image.decode();

  const canvas = document.createElement('canvas');

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = Math.min(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;

  context.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);

  const data = context.getImageData(0, 0, WIDTH, HEIGHT).data;
  const alpha = new Uint8Array(WIDTH * HEIGHT);

  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];

  return alpha;
}

/** Resolves once a good part of the element is on screen (right away if it already is). */
function whenVisible(element: Element): Promise<void> {
  return new Promise(resolve => {
    if (typeof IntersectionObserver === 'undefined') {
      resolve();
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          resolve();
        }
      },
      { threshold: 0.4 }
    );

    observer.observe(element);
  });
}

/**
 * A portrait made of scan lines. When the picture changes the old lines break up
 * and slide away while the new ones slide in, from the top down.
 */
export type PortraitTransition = 'rows' | 'sweep';

export function PortraitCanvas({
  src,
  alt,
  className,
  transition = 'rows',
}: {
  src: string;
  alt: string;
  className?: string;
  /** rows: the lines break up and slide sideways (another person); sweep: a wipe from left to right (same person). */
  transition?: PortraitTransition;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const current = useRef<Uint8Array | null>(null);
  const frame = useRef(0);
  const token = useRef(0);
  const moving = useRef(false);
  const modeRef = useRef<PortraitTransition>(transition);

  modeRef.current = transition;
  const mouse = useRef({ x: 0, y: 0, tx: 0, ty: 0, energy: 0, inside: false });

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) return;

    const context = canvas.getContext('2d')!;
    const output = context.createImageData(WIDTH, HEIGHT);
    const mine = ++token.current;

    const paint = (alpha: Uint8Array) => {
      const pixels = output.data;

      for (let i = 0; i < alpha.length; i++) {
        const at = i * 4;

        pixels[at] = pixels[at + 1] = pixels[at + 2] = INK;
        pixels[at + 3] = alpha[i];
      }

      context.putImageData(output, 0, 0);
    };

    void loadAlpha(src).then(next => {
      if (token.current !== mine) return;

      const previous = current.current;

      current.current = next;

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        paint(next);
        return;
      }

      // First picture: the same distortion as the mouse, strong and spread over the whole portrait,
      // calming down until the portrait is still. It waits until it is scrolled into view.
      if (!previous) {
        let start = 0;
        const reveal = new Uint8Array(WIDTH * HEIGHT);
        const sides = new Float32Array(Math.ceil(HEIGHT / BAND)).map(() => (Math.random() < 0.5 ? -1 : 1));
        const falloff = new Float32Array(WIDTH);
        const rowWeight = new Float32Array(HEIGHT);

        moving.current = true;

        const intro = (now: number) => {
          if (token.current !== mine) return;

          const progress = clamp((now - start) / INTRO);

          if (progress >= 1) {
            moving.current = false;
            paint(next);
            return;
          }

          const calm = 1 - (1 - progress) ** 3; // fast at first, then settles
          const energy = 1.15 * (1 - calm);
          const sigma = 340 - calm * 250;
          const cx = WIDTH * (0.5 + 0.12 * Math.sin(progress * Math.PI * 2));
          const cy = HEIGHT * (0.25 + 0.3 * calm);

          for (let i = 0; i < WIDTH; i++) falloff[i] = Math.exp(-(i * i) / (2 * sigma * sigma));
          for (let y = 0; y < HEIGHT; y++) rowWeight[y] = Math.exp(-((y - cy) ** 2) / (2 * sigma * sigma));

          for (let y = 0; y < HEIGHT; y++) {
            const band = (y / BAND) | 0;
            const wy = rowWeight[y] * energy;
            const wobble = 0.6 + 0.4 * Math.sin(now * 0.02 + band * 1.7);

            for (let x = 0; x < WIDTH; x++) {
              const index = y * WIDTH + x;
              const w = wy * falloff[Math.min(WIDTH - 1, Math.abs(x - cx) | 0)];
              let value = 0;

              if (w < 0.01) {
                value = next[index];
              } else {
                const fromX = x - Math.round(sides[band] * 70 * w * wobble);

                if (fromX >= 0 && fromX < WIDTH && noise[index] >= w * w * 0.35) value = next[y * WIDTH + fromX];
              }

              reveal[index] = value;
            }
          }

          paint(reveal);
          frame.current = requestAnimationFrame(intro);
        };

        void whenVisible(canvas).then(() => {
          if (token.current !== mine) return;

          start = performance.now();
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(intro);
        });
        return;
      }

      const bands = Math.ceil(HEIGHT / BAND);
      const delay = new Float32Array(bands);
      const side = new Float32Array(bands);

      for (let band = 0; band < bands; band++) {
        delay[band] = (band / bands) * 0.4 + Math.random() * 0.25;
        side[band] = Math.random() < 0.5 ? -1 : 1;
      }

      const mode = modeRef.current;
      const columns = Math.ceil(WIDTH / 6);
      const colJitter = new Float32Array(columns).map(() => Math.random() * 0.12);
      const colSide = new Float32Array(columns).map(() => (Math.random() < 0.5 ? -1 : 1));
      const start = performance.now();
      moving.current = true;
      const mixed = new Uint8Array(WIDTH * HEIGHT);

      const step = (now: number) => {
        if (token.current !== mine) return;

        const progress = clamp((now - start) / DURATION);

        if (progress >= 1) {
          moving.current = false;
          paint(next);
          return;
        }

        if (mode === 'sweep') {
          for (let x = 0; x < WIDTH; x++) {
            const column = (x / 6) | 0;
            const lead = (x / WIDTH) * 0.5 + colJitter[column];
            const arriving = clamp((progress - lead) / 0.35);
            const leaving = clamp((progress - lead + 0.12) / 0.3);
            const arrivalShift = Math.round(((1 - arriving) * (1 - arriving) * colSide[column] * 70) / BAND) * BAND;
            const leaveShift = Math.round((leaving * leaving * -colSide[column] * 45) / BAND) * BAND;

            for (let y = 0; y < HEIGHT; y++) {
              const index = y * WIDTH + x;
              let value = 0;
              const fromY = y - leaveShift;

              if (fromY >= 0 && fromY < HEIGHT && noise[index] >= leaving) value = previous[fromY * WIDTH + x];

              const toY = y - arrivalShift;

              if (toY >= 0 && toY < HEIGHT && noise[index] < arriving) {
                const incoming = next[toY * WIDTH + x];

                if (incoming > value) value = incoming;
              }

              mixed[index] = value;
            }
          }

          paint(mixed);
          frame.current = requestAnimationFrame(step);
          return;
        }

        for (let y = 0; y < HEIGHT; y++) {
          const band = (y / BAND) | 0;
          const arriving = clamp((progress - delay[band]) / 0.4);
          const leaving = clamp((progress - delay[band] * 0.6) / 0.35);
          const arrivalShift = Math.round((1 - arriving) * (1 - arriving) * side[band] * 110);
          const leaveShift = Math.round(leaving * leaving * -side[band] * 70);

          for (let x = 0; x < WIDTH; x++) {
            const index = y * WIDTH + x;
            let value = 0;

            const fromX = x - leaveShift;

            if (fromX >= 0 && fromX < WIDTH && noise[index] >= leaving) {
              value = previous[y * WIDTH + fromX];
            }

            const toX = x - arrivalShift;

            if (toX >= 0 && toX < WIDTH && noise[index] < arriving) {
              const incoming = next[y * WIDTH + toX];

              if (incoming > value) value = incoming;
            }

            mixed[index] = value;
          }
        }

        paint(mixed);
        frame.current = requestAnimationFrame(step);
      };

      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(step);
    });

    return () => cancelAnimationFrame(frame.current);
  }, [src]);

  // The distortion under the mouse: it fades in when the pointer enters and fades out when it
  // leaves, then the plain portrait is drawn once. It pauses while a transition is drawing.
  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const context = canvas.getContext('2d')!;
    const output = context.createImageData(WIDTH, HEIGHT);
    const pixels = output.data;
    const MOUSE_SIGMA = 90;
    const mouseFalloff = new Float32Array(WIDTH);
    const mouseRow = new Float32Array(HEIGHT);
    const sides = new Float32Array(Math.ceil(HEIGHT / BAND)).map(() => (Math.random() < 0.5 ? -1 : 1));
    const state = mouse.current;
    let raf = 0;
    let last = 0;
    let phase = 0;
    let dirty = false;

    for (let i = 0; i < WIDTH; i++) {
      mouseFalloff[i] = Math.exp(-(i * i) / (2 * MOUSE_SIGMA * MOUSE_SIGMA));
    }

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);

      const base = current.current;
      const active = state.inside || state.energy > 0;

      if (!base || moving.current) return;

      // Nothing under the mouse: draw the plain portrait once, then rest.
      if (!active) {
        if (dirty) {
          dirty = false;

          for (let i = 0; i < base.length; i++) {
            const at = i * 4;

            pixels[at] = pixels[at + 1] = pixels[at + 2] = INK;
            pixels[at + 3] = base[i];
          }

          context.putImageData(output, 0, 0);
        }

        last = 0;
        return;
      }

      if (now - last < 15) return;

      dirty = true;

      const dt = Math.min(64, now - (last || now));

      last = now;

      // Mouse: eased in and out, and the point follows the pointer softly.
      state.energy += ((state.inside ? 1 : 0) - state.energy) * Math.min(1, dt / 139);
      state.x += (state.tx - state.x) * Math.min(1, dt / 67);
      state.y += (state.ty - state.y) * Math.min(1, dt / 67);
      if (!state.inside && state.energy < 0.005) state.energy = 0;

      phase += dt * 0.02;

      const mouseEnergy = state.energy;
      const mx = state.x;

      for (let y = 0; y < HEIGHT; y++) {
        mouseRow[y] = mouseEnergy ? Math.exp(-((y - state.y) ** 2) / (2 * MOUSE_SIGMA * MOUSE_SIGMA)) * mouseEnergy : 0;
      }

      for (let y = 0; y < HEIGHT; y++) {
        const band = (y / BAND) | 0;
        const wobble = 0.6 + 0.4 * Math.sin(phase + band * 1.7);

        for (let x = 0; x < WIDTH; x++) {
          const index = y * WIDTH + x;
          const wm = mouseRow[y] ? mouseRow[y] * mouseFalloff[Math.min(WIDTH - 1, Math.abs(x - mx) | 0)] : 0;
          const w = Math.min(1, wm);
          let value = 0;

          if (w < 0.01) {
            value = base[index];
          } else {
            const fromX = x - Math.round(sides[band] * 55 * wm * wobble);

            if (fromX >= 0 && fromX < WIDTH && noise[index] >= w * w * 0.35) value = base[y * WIDTH + fromX];
          }

          const at = index * 4;

          pixels[at] = pixels[at + 1] = pixels[at + 2] = INK;
          pixels[at + 3] = value;
        }
      }

      context.putImageData(output, 0, 0);
    };

    raf = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(raf);
  }, []);

  // The drawing loop above reads the pointer; these only record where it is.
  const hover = useCallback(() => undefined, []);

  const track = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const state = mouse.current;
    const x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * HEIGHT;

    // Entering fresh: start from the pointer. Re-entering while the effect is still fading: glide there.
    if (!state.inside && state.energy < 0.05) {
      state.x = x;
      state.y = y;
    }

    state.tx = x;
    state.ty = y;
    state.inside = true;
    hover();
  };

  return (
    <canvas
      onPointerMove={track}
      onPointerEnter={track}
      onPointerLeave={() => {
        mouse.current.inside = false;
        hover();
      }}
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={alt}
      className={className}
      style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
    />
  );
}
