import React from 'react';

/**
 * Compatibility types for pre-Hippo approval state. Sponsored gas execution is
 * deliberately unavailable; these components render nothing.
 */
export type GasLessConfig = {
  theme_color?: string;
  dark_color?: string;
  [key: string]: unknown;
};

export function GasLessNotEnough(_props: Record<string, unknown>) {
  return null;
}

export function GasLessActivityToSign(_props: Record<string, unknown>) {
  return null;
}

export const GasLessAnimatedWrapper = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...rest }, ref) => (
  <div ref={ref} className={className} {...rest} />
));

export function GasAccountTips(_props: Record<string, unknown>) {
  return null;
}
