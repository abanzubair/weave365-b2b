'use client';

/**
 * @file MotionPrimitives.jsx
 * @description Zero-dependency CSS-powered motion primitives (BlurFade & TextLoop)
 * tuned for Weave 365 with built-in prefers-reduced-motion support.
 */
import '../../styles/glassPrimitives.css';
import { Children, useEffect, useState } from 'react';

export function BlurFade({
  children,
  className = '',
  delay = 0,
  duration = 0.22,
  yOffset = 6,
}) {
  return (
    <div
      className={`w365-blur-fade ${className}`.trim()}
      style={{
        '--bf-delay': `${delay}s`,
        '--bf-duration': `${duration}s`,
        '--bf-offset': `${yOffset}px`,
      }}
    >
      {children}
    </div>
  );
}

export function TextLoop({
  children,
  className = '',
  interval = 1.4,
  stopOnEnd = false,
  onIndexChange,
}) {
  const items = Children.toArray(children);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return undefined;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => {
        if (stopOnEnd && prev >= items.length - 1) {
          clearInterval(timer);
          return prev;
        }
        const next = (prev + 1) % items.length;
        onIndexChange?.(next);
        return next;
      });
    }, Math.max(400, interval * 1000));

    return () => clearInterval(timer);
  }, [items.length, interval, stopOnEnd, onIndexChange]);

  if (items.length === 0) return null;

  return (
    <div className={`w365-text-loop ${className}`.trim()}>
      <div key={currentIndex} className="w365-text-loop-item">
        {items[currentIndex]}
      </div>
    </div>
  );
}
