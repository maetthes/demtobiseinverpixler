export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'exponential' | 'bounce';

export const easingFunctions: Record<EasingType, (t: number) => number> = {
  linear: (t: number) => t,
  
  'ease-in': (t: number) => t * t * t, // Cubic ease-in
  
  'ease-out': (t: number) => 1 - Math.pow(1 - t, 3), // Cubic ease-out
  
  'ease-in-out': (t: number) => {
    return t < 0.5 
      ? 4 * t * t * t 
      : 1 - Math.pow(-2 * t + 2, 3) / 2;
  },
  
  exponential: (t: number) => {
    return t === 0 ? 0 : Math.pow(2, 10 * t - 10);
  },
  
  bounce: (t: number) => {
    // We want easeInBounce or easeOutBounce?
    // Let's use easeOutBounce so it bounces at the very end when it reveals!
    const n1 = 7.5625;
    const d1 = 2.75;

    if (t < 1 / d1) {
      return n1 * t * t;
    } else if (t < 2 / d1) {
      return n1 * (t - 1.5 / d1) * (t - 1.5 / d1) + 0.75;
    } else if (t < 2.5 / d1) {
      return n1 * (t - 2.25 / d1) * (t - 2.25 / d1) + 0.9375;
    } else {
      return n1 * (t - 2.625 / d1) * (t - 2.625 / d1) + 0.984375;
    }
  }
};

/**
 * Returns the eased progress given a type and a linear progress t (between 0 and 1)
 */
export function getEasedProgress(t: number, type: EasingType): number {
  const clampT = Math.max(0, Math.min(1, t));
  const fn = easingFunctions[type] || easingFunctions.linear;
  return fn(clampT);
}

/**
 * Generates an SVG path data string (d) representing the easing curve
 * within a viewBox of 0 0 100 100
 */
export function getEasingPath(type: EasingType): string {
  const points: string[] = [];
  const steps = 40;
  
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * 100;
    const t = i / steps;
    const eased = getEasedProgress(t, type);
    // In SVG, y=0 is top, y=100 is bottom. Easing curves go from 0 (bottom) to 1 (top).
    // So we map eased = 0 to y = 100, eased = 1 to y = 0.
    const y = 100 - (eased * 100);
    points.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  
  return points.join(' ');
}
