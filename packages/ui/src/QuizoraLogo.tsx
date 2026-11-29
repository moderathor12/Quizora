export interface QuizoraLogoProps {
  /** 'primary' shows icon + wordmark; 'compact' shows icon only */
  variant?: 'primary' | 'compact';
  /** 'light' for light backgrounds, 'dark' for dark backgrounds */
  surface?: 'light' | 'dark';
  /** Subtitle badge, e.g. 'Studio' or 'Viewer' */
  productLabel?: string;
  size?: number;
}

/**
 * Minimalist Quizora brand mark combining the letter Q and a play symbol.
 * Visually consistent across Studio and Viewer.
 */
export function QuizoraLogo({
  variant = 'primary',
  surface = 'light',
  productLabel,
  size = 32,
}: QuizoraLogoProps) {
  const textColor = surface === 'dark' ? '#F8FAFC' : '#0F172A';
  const subColor = surface === 'dark' ? '#94A3B8' : '#64748B';
  const markBg = surface === 'dark' ? '#3B82F6' : '#2459D6';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        userSelect: 'none',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="9" fill={markBg} />
        {/* Stylized Q ring */}
        <circle cx="17" cy="17" r="8.5" stroke="#FFFFFF" strokeWidth="3" />
        {/* Q tail + subtle play arrow */}
        <path
          d="M22.5 22.5L28 28"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M15 13.5L20.5 17L15 20.5V13.5Z" fill="#60A5FA" />
      </svg>

      {variant === 'primary' && (
        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
          <span
            style={{
              fontWeight: 700,
              fontSize: Math.round(size * 0.52),
              color: textColor,
              letterSpacing: '-0.025em',
            }}
          >
            Quizora
          </span>
          {productLabel && (
            <span
              style={{
                fontSize: Math.round(size * 0.34),
                fontWeight: 500,
                color: subColor,
              }}
            >
              {productLabel}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
