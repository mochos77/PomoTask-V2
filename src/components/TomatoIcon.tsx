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
  const renderedSize = Math.max(18, Math.round(size * 1.3));

  if (variant === 'outline') {
    return (
      <svg
        width={renderedSize}
        height={renderedSize}
        viewBox="0 0 24 24"
        fill="none"
        className={`tomato-icon shrink-0 ${className}`}
        aria-hidden="true"
      >
        <path
          d="M12 5.4C6.8 5.4 2.8 8.9 2.8 13.7C2.8 18.7 6.8 21.8 12 21.8C17.2 21.8 21.2 18.7 21.2 13.7C21.2 8.9 17.2 5.4 12 5.4Z"
          stroke="#A8B0A6"
          strokeWidth="1.8"
          strokeDasharray="2.8 2.2"
        />
        <path
          d="M12 5.4C12 3.5 13 2.3 14.5 1.8M12 5.4C10.1 4.3 8.7 4.5 7.4 5.6M12 5.4C13.9 4.3 15.3 4.5 16.6 5.6M12 5.4V7.2"
          stroke="#98A296"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const bodyFill = variant === 'sage' ? '#6F8F77' : '#E05136';
  const bodyHighlight = variant === 'sage' ? '#92B89B' : '#FF866B';
  const leafStroke = variant === 'sage' ? '#35543D' : '#3E7A49';

  return (
    <svg
      width={renderedSize}
      height={renderedSize}
      viewBox="0 0 24 24"
      fill="none"
      className={`tomato-icon shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12 5.5C6.8 5.5 2.6 9 2.6 13.8C2.6 18.9 6.6 21.9 12 21.9C17.4 21.9 21.4 18.9 21.4 13.8C21.4 9 17.2 5.5 12 5.5Z"
        fill={bodyFill}
      />
      <ellipse cx="8.6" cy="11.2" rx="2.5" ry="1.45" transform="rotate(-24 8.6 11.2)" fill={bodyHighlight} opacity="0.65" />
      <path
        d="M12 5.5C12 3.5 13.1 2.3 14.6 1.8M12 5.5C10.1 4.3 8.6 4.6 7.3 5.8M12 5.5C13.9 4.3 15.4 4.6 16.7 5.8M12 5.5V7.6"
        stroke={leafStroke}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
