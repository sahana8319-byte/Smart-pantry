import React from 'react';

interface BrandMarkProps {
  className?: string;
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = '', size = 28 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#14532D" />
      <path
        d="M9 11.5V9.5C9 8.94772 9.44772 8.5 10 8.5H12"
        stroke="#ECFDF5"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M20 8.5H22C22.5523 8.5 23 8.94772 23 9.5V11.5"
        stroke="#ECFDF5"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M23 20.5V22.5C23 23.0523 22.5523 23.5 22 23.5H20"
        stroke="#ECFDF5"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12 23.5H10C9.44772 23.5 9 23.0523 9 22.5V20.5"
        stroke="#ECFDF5"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12.5 19.5C12.5 15.2 15.1 12.2 19.8 12.2C19.8 16.8 16.9 19.5 12.5 19.5Z"
        fill="#86EFAC"
      />
      <path
        d="M12.5 19.5L16.8 15.2"
        stroke="#14532D"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
};
