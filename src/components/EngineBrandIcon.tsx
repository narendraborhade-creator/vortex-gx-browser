import type { SearchEngineId } from '../types/browser';

export function VortexLogo({ accentColor = '#FA1E4E', size = 24 }: { accentColor?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M16 3L28 9.8V22.2L16 29L4 22.2V9.8L16 3Z"
        stroke={accentColor}
        strokeWidth="2.2"
        fill="rgba(255,255,255,0.03)"
      />
      <path
        d="M10.5 11.5L16 22L21.5 11.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="9.5" r="1.6" fill={accentColor} />
    </svg>
  );
}

export function EngineBrandIcon({
  engine,
  size = 16,
}: {
  engine: SearchEngineId;
  size?: number;
}) {
  if (engine === 'google') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.51Z"
          fill="#4285F4"
        />
        <path
          d="M12 22.2c2.76 0 5.08-.91 6.77-2.46l-3.3-2.56c-.91.61-2.08.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H2.85v2.64A10.2 10.2 0 0 0 12 22.2Z"
          fill="#34A853"
        />
        <path
          d="M6.26 13.94a6.13 6.13 0 0 1 0-3.88V7.42H2.85a10.2 10.2 0 0 0 0 9.16l3.41-2.64Z"
          fill="#FBBC05"
        />
        <path
          d="M12 5.84c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 2.8 14.76 1.8 12 1.8A10.2 10.2 0 0 0 2.85 7.42l3.41 2.64C7.07 7.64 9.33 5.84 12 5.84Z"
          fill="#EA4335"
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="10" fill="#DE5833" />
      <path
        d="M8.5 15.8c0-2.6 1.2-7.8 4.4-7.8 1.6 0 2.6 1.1 2.6 2.7 0 1.4-.9 2.3-2.1 2.6l2.4 1.1c.6.3.7 1 .1 1.4-.9.6-2.4.7-3.5.3-.5-.2-.9-.1-1.3.4-.6.7-2.6.5-2.6-.7Z"
        fill="#FFFFFF"
      />
      <circle cx="13" cy="10.4" r="0.9" fill="#18181B" />
    </svg>
  );
}
