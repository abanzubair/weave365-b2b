'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check } from '../../components/icons.jsx';

/* ==========================================================================
   WebGL2 Dithering Shader (adapted from AdmitOneTicket by @larsen66)
   Tuned to Weave 365 Midnight Slate Navy + Antique Zari Gold palette.
   Gracefully falls back to CSS gradient if WebGL2 is unavailable.
   ========================================================================== */

const VERTEX_SHADER_SOURCE = `#version 300 es
precision mediump float;
layout(location = 0) in vec4 a_position;
void main() {
  gl_Position = a_position;
}`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision mediump float;

uniform float u_time;
uniform vec2 u_resolution;
uniform float u_pixelRatio;
uniform float u_pxSize;
uniform vec4 u_colorBack;
uniform vec4 u_colorFront;
uniform float u_scale;

out vec4 fragColor;

#define TWO_PI 6.28318530718
#define PI 3.14159265358979323846

const int bayer8x8[64] = int[64](
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21
);

float getBayerValue(vec2 uv) {
  ivec2 pos = ivec2(fract(uv / 8.0) * 8.0);
  int index = pos.y * 8 + pos.x;
  return float(bayer8x8[index]) / 64.0;
}

void main() {
  float t = 0.42 * u_time;
  float pxSize = max(1.0, u_pxSize * u_pixelRatio);
  vec2 pxSizeUV = (gl_FragCoord.xy - 0.5 * u_resolution) / pxSize;
  vec2 canvasPixelizedUV = (floor(pxSizeUV) + 0.5) * pxSize;
  vec2 shapeUV = (canvasPixelizedUV / u_resolution) * (3.0 / max(0.5, u_scale));

  // Silk warp interference pattern
  for (float i = 1.0; i < 6.0; i++) {
    shapeUV.x += (0.55 / i) * cos(i * 2.4 * shapeUV.y + t);
    shapeUV.y += (0.55 / i) * cos(i * 1.45 * shapeUV.x + t);
  }

  float shape = 0.14 / max(0.001, abs(sin(t - shapeUV.y - shapeUV.x)));
  shape = smoothstep(0.05, 0.96, shape) * 0.82;

  float dithering = getBayerValue(pxSizeUV) - 0.5;
  float res = step(0.5, shape + dithering);

  vec3 fg = u_colorFront.rgb * u_colorFront.a;
  vec3 bg = u_colorBack.rgb * u_colorBack.a;
  vec3 color = mix(bg, fg, res);
  fragColor = vec4(color, 1.0);
}`;

const REF_WIDTH = 741;
export const TICKET_GEOMETRY = {
  aspect: 741 / 425,
  cornerRadius: 25 / REF_WIDTH,
  notchRadius: 21 / REF_WIDTH,
  perforation: 562 / REF_WIDTH,
};

function hexToRgba(hex) {
  const clean = String(hex || '#000000').replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [r, g, b, 1];
}

export function buildTicketClipPath(width, height, geometry = TICKET_GEOMETRY) {
  const r = geometry.cornerRadius * width;
  const n = geometry.notchRadius * width;
  const p = geometry.perforation * width;
  return [
    `M ${r} 0`,
    `L ${p - n} 0`,
    `A ${n} ${n} 0 0 0 ${p + n} 0`,
    `L ${width - r} 0`,
    `A ${r} ${r} 0 0 0 ${width} ${r}`,
    `L ${width} ${height - r}`,
    `A ${r} ${r} 0 0 0 ${width - r} ${height}`,
    `L ${p + n} ${height}`,
    `A ${n} ${n} 0 0 0 ${p - n} ${height}`,
    `L ${r} ${height}`,
    `A ${r} ${r} 0 0 0 0 ${height - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 0 ${r} 0`,
    'Z',
  ].join(' ');
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(MOTION_QUERY);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(MOTION_QUERY).matches,
    () => false
  );
}

function ShaderBackdrop({ width, height, colorBack, colorFront, speed, pxSize = 1.6, scale = 1.3 }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return undefined;

    const canvas = document.createElement('canvas');
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    } catch {
      return undefined;
    }
    if (!gl) return undefined;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vs || !fs) return undefined;

    const program = gl.createProgram();
    if (!program) return undefined;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return undefined;
    }
    gl.detachShader(program, vs);
    gl.detachShader(program, fs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const posLoc = gl.getAttribLocation(program, 'a_position');
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, 'u_time');
    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uDpr = gl.getUniformLocation(program, 'u_pixelRatio');
    const uPxSize = gl.getUniformLocation(program, 'u_pxSize');
    const uBack = gl.getUniformLocation(program, 'u_colorBack');
    const uFront = gl.getUniformLocation(program, 'u_colorFront');
    const uScale = gl.getUniformLocation(program, 'u_scale');

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);

    gl.useProgram(program);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uDpr, dpr);
    gl.uniform1f(uPxSize, pxSize);
    gl.uniform1f(uScale, scale);
    gl.uniform4fv(uBack, hexToRgba(colorBack));
    gl.uniform4fv(uFront, hexToRgba(colorFront));

    container.appendChild(canvas);

    let rafId = null;
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();

    const draw = (now) => {
      if (disposed) return;
      const dt = now - lastTime;
      lastTime = now;
      if (speed > 0 && !document.hidden) {
        elapsed += dt * speed;
      }
      gl.uniform1f(uTime, elapsed * 0.001);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (speed > 0 && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (speed > 0 && rafId === null && !disposed) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    draw(lastTime);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId !== null) cancelAnimationFrame(rafId);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      canvas.remove();
    };
  }, [width, height, colorBack, colorFront, speed, pxSize, scale]);

  return <div ref={containerRef} className="nyo-shader-layer" aria-hidden="true" />;
}

export function NewYearTicket({
  presenter,
  event,
  headline,
  subline,
  codLine,
  couponCode,
  termsLine,
  stubText,
  watermark,
  width = 560,
  copied = false,
  onCopyCode,
}) {
  const effectiveAspect =
    width < 460
      ? 1.5 + ((width - 296) / (460 - 296)) * (TICKET_GEOMETRY.aspect - 1.5)
      : TICKET_GEOMETRY.aspect;
  const height = width / Math.max(1.5, Math.min(TICKET_GEOMETRY.aspect, effectiveAspect));
  const perfX = TICKET_GEOMETRY.perforation * width;
  const padX = Math.max(19, (57 / REF_WIDTH) * width);
  const padRight = Math.max(12, (28 / REF_WIDTH) * width);
  const padY = Math.max(15, (42 / REF_WIDTH) * width);
  const clipPath = `path('${buildTicketClipPath(width, height)}')`;

  const reducedMotion = usePrefersReducedMotion();
  const cardRef = useRef(null);
  const glareRef = useRef(null);
  const [engaged, setEngaged] = useState(false);

  // Track cursor across the viewport with a soft magnetic halo around the card
  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') return undefined;

    const resetCard = () => {
      setEngaged(false);
      if (cardRef.current) {
        cardRef.current.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale(1)';
      }
      if (glareRef.current) {
        glareRef.current.style.background = 'transparent';
      }
    };

    const handlePointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      const el = cardRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;

      // Normalized coordinates from card center ([-0.5, 0.5] inside the card)
      const dx = (e.clientX - cx) / rect.width;
      const dy = (e.clientY - cy) / rect.height;

      // Distance outside the card edges (0 inside card, grows smoothly outward)
      const ox = Math.max(0, Math.abs(dx) - 0.5);
      const oy = Math.max(0, Math.abs(dy) - 0.5);
      const distOutside = Math.hypot(ox, oy);

      // Extended proximity halo (~0.9x card size beyond every edge)
      const haloRadius = 0.9;
      if (distOutside >= haloRadius) {
        resetCard();
        return;
      }

      // Smoothstep falloff: 1.0 inside the card -> gently tapers to 0 at halo edge
      const isInsideCard = distOutside === 0;
      const t = 1 - distOutside / haloRadius;
      const influence = t * t * (3 - 2 * t);

      setEngaged(true);

      // Only tilt & lift when the pointer is inside the card; outside stays still with highlight only
      if (isInsideCard) {
        const rotateX = -(dy * 2) * 8.5;
        const rotateY = dx * 2 * 8.5;
        el.style.transform = `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(1.018)`;
      } else {
        el.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale(1)';
      }

      if (glareRef.current) {
        const glareX = Math.max(-20, Math.min(120, (dx + 0.5) * 100));
        const glareY = Math.max(-20, Math.min(120, (dy + 0.5) * 100));
        const glareAlpha = ((isInsideCard ? 0.48 : 0.42) * influence).toFixed(3);
        glareRef.current.style.background = `radial-gradient(42% 58% at ${glareX}% ${glareY}%, rgba(255,255,255,${glareAlpha}) 0%, rgba(255,255,255,0) 70%)`;
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', resetCard);
    window.addEventListener('blur', resetCard);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', resetCard);
      window.removeEventListener('blur', resetCard);
    };
  }, [reducedMotion]);

  // Proportional font sizing with readable mobile floors
  const s = width / REF_WIDTH;
  const labelFontSize = Math.max(9.5, 20 * s);
  const headlineFontSize = Math.max(38, 102 * s);
  const sublineFontSize = Math.max(10.5, 23 * s);
  const codFontSize = Math.max(12.5, 27 * s);
  const footerFontSize = Math.max(8, 16 * s);
  const stubCodeFontSize = Math.max(20, 58 * s);
  const stubHintFontSize = Math.max(8.5, 13.5 * s);
  const watermarkFontSize = Math.max(54, 134 * s);
  const dashPx = Math.max(5, 8 * s);
  const gapPx = Math.max(10, 16 * s);

  return (
    <div
      ref={cardRef}
      className="nyo-tilt-wrap"
      style={{
        transition: engaged
          ? 'transform 110ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1)',
        transform: 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale(1)',
      }}
    >
      <div
        className="nyo-ticket"
        style={{ width, height, clipPath }}
      >
        {/* WebGL2 Silk Dither Shader — Warm Ivory & Champagne Zari */}
        <ShaderBackdrop
          width={width}
          height={height}
          colorBack="#fbf6ee"
          colorFront="#ead8bf"
          speed={reducedMotion ? 0 : 0.32}
          pxSize={1.5}
          scale={1.35}
        />

        {/* Delicate metallic sheen overlay */}
        <div className="nyo-ticket-frame" aria-hidden="true" />

        {/* Vertical dashed perforation */}
        <div
          className="nyo-perforation"
          aria-hidden="true"
          style={{
            left: perfX,
            width: Math.max(1, 2 * s),
            backgroundImage: `repeating-linear-gradient(to bottom, rgba(146, 107, 56, 0.45) 0 ${dashPx}px, transparent ${dashPx}px ${gapPx}px)`,
          }}
        />

        {/* Giant 2027 vertical watermark behind stub */}
        <div
          className="nyo-watermark"
          aria-hidden="true"
          style={{
            left: perfX,
            width: width - perfX,
            height,
          }}
        >
          <span className="nyo-watermark-text" style={{ fontSize: watermarkFontSize }}>
            {watermark}
          </span>
        </div>

        {/* Crisp typography & interactive coupon pill */}
        <div className="nyo-content">
          <div
            className="nyo-main"
            style={{
              width: perfX,
              padding: `${padY}px ${padRight}px ${padY}px ${padX}px`,
            }}
          >
            <div
              className="nyo-label"
              style={{
                fontSize: labelFontSize,
                lineHeight: 1.32,
                letterSpacing: '0.12em',
              }}
            >
              <span className="nyo-label-presenter">{presenter}</span>
              <span className="nyo-label-event">{event}</span>
            </div>

            <div className="nyo-hero-block">
              <div className="nyo-headline" style={{ fontSize: headlineFontSize }}>
                {headline}
              </div>
              {subline && (
                <div className="nyo-subline" style={{ fontSize: sublineFontSize }}>
                  {subline}
                </div>
              )}
            </div>

            <div className="nyo-footer-group">
              {codLine && (
                <div
                  className="nyo-cod-line"
                  style={{
                    fontSize: codFontSize,
                    letterSpacing: width < 440 ? '0.06em' : '0.08em',
                  }}
                >
                  {codLine}
                </div>
              )}
              <div
                className="nyo-footer"
                style={{
                  fontSize: footerFontSize,
                  letterSpacing: width < 440 ? '0.03em' : '0.09em',
                }}
              >
                {termsLine}
              </div>
            </div>
          </div>

          <button
            type="button"
            className={`nyo-stub-btn${copied ? ' nyo-stub-btn--copied' : ''}`}
            onClick={onCopyCode}
            aria-label={`Copy coupon code ${couponCode}`}
            style={{
              left: perfX,
              width: width - perfX,
              height,
            }}
          >
            <span
              className="nyo-stub-code"
              style={{
                fontSize: stubCodeFontSize,
                letterSpacing: '0.06em',
              }}
            >
              {couponCode}
            </span>
            <span
              className="nyo-stub-hint"
              style={{
                fontSize: stubHintFontSize,
                letterSpacing: '0.16em',
              }}
            >
              {copied ? (
                <>
                  COPIED <Check size={Math.max(10, Math.round(13 * s))} />
                </>
              ) : (
                'TAP TO COPY'
              )}
            </span>
          </button>
        </div>
      </div>

      {/* Specular glare overlay following pointer */}
      <div
        ref={glareRef}
        className="nyo-tilt-glare"
        aria-hidden="true"
        style={{
          clipPath,
          transition: engaged ? 'background 100ms ease-out' : 'background 420ms ease-out',
        }}
      />
    </div>
  );
}
