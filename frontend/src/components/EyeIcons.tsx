import React from 'react';

interface EyeIconProps {
  className?: string;
}

/**
 * Clean, modern open eye icon matching the reference design:
 * Smooth almond contour with centered circular pupil ring & dot.
 */
export const EyeIcon: React.FC<EyeIconProps> = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3.2" strokeWidth="2" />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

/**
 * Clean, modern slashed eye icon matching the reference design:
 * Smooth contour with a prominent diagonal slash cutting through the center.
 */
export const EyeOffIcon: React.FC<EyeIconProps> = ({ className = "w-5 h-5" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.4 0 10 7 10 7a18.2 18.2 0 0 1-4.14 4.88" />
    <path d="M6.61 6.61A18.8 18.8 0 0 0 2 12s3.6 7 10 7a10.4 10.4 0 0 0 4.39-.98" />
    <path d="M9.88 9.88a3.2 3.2 0 1 0 4.24 4.24" strokeWidth="2" />
    <line x1="3" y1="3" x2="21" y2="21" strokeWidth="2" />
  </svg>
);
