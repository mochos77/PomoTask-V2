import React from 'react';

interface TomatoIconProps {
  variant?: 'coral' | 'sage' | 'outline';
  size?: number;
  className?: string;
}

export const TomatoIcon: React.FC<TomatoIconProps> = ({
  variant = 'coral',
  size = 18,
  className = '',
}) => {
  if (variant === 'outline') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M12 6.5C8.1 6.5 5 9.4 5 13.3C5 17.5 8 20.5 12 20.5C16 20.5 19 17.5 19 13.3C19 9.4 15.9 6.5 12 6.5Z"
          stroke="#B8BDB4"
          strokeWidth="1.7"
          strokeDasharray="2.5 2"
        />
        <path
          d="M12 6.5C12 4.8 12.8 3.6 14 3M12 6.5C10.5 5.6 9.3 5.8 8.3 6.7M12 6.5C13.5 5.6 14.7 5.8 15.7 6.7"
          stroke="#A6ADA2"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const bodyFill = variant === 'sage' ? '#6F8F77' : '#D95338';
  const bodyHighlight = variant === 'sage' ? '#88A68F' : '#EB6B4F';
  const leafStroke = variant === 'sage' ? '#3B5742' : '#4C7A52';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 6.8C7.8 6.8 4.5 9.7 4.5 13.7C4.5 17.9 7.6 20.8 12 20.8C16.4 20.8 19.5 17.9 19.5 13.7C19.5 9.7 16.2 6.8 12 6.8Z"
        fill={bodyFill}
      />
      <ellipse cx="9.2" cy="11.5" rx="2" ry="1.2" transform="rotate(-24 9.2 11.5)" fill={bodyHighlight} opacity="0.55" />
      <path
        d="M12 6.8C12 4.9 12.9 3.6 14.2 3M12 6.8C10.4 5.7 9 5.9 8 7M12 6.8C13.6 5.7 15 5.9 16 7M12 6.8V8.4"
        stroke={leafStroke}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
