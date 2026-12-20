export function NutriCareLogo({ size = 34, showWordmark = true, stack = false }: { size?: number; showWordmark?: boolean; stack?: boolean }) {
  return (
    <div className={`inline-flex items-center ${stack ? 'flex-col gap-2' : 'gap-2.5'} select-none`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="12" fill="var(--nc-mint)" />
        {/* Stem */}
        <path
          d="M20 31V18"
          stroke="#2E6B43"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Left darker green leaf */}
        <path
          d="M20 22C13 22 9.5 17 10 10.5C16.5 10.5 20 14.5 20 22Z"
          fill="#2E6B43"
        />
        {/* Right mid green leaf */}
        <path
          d="M20 19C20.5 12.5 24 9 30 9.5C30.2 15.8 26.5 19.2 20 19Z"
          fill="#5BBF7D"
        />
      </svg>
      {showWordmark && (
        <span className={`${stack ? 'text-2xl' : 'text-lg'} font-extrabold tracking-tight leading-none whitespace-nowrap`}>
          <span style={{ color: 'var(--nc-text)' }}>NutriCare </span>
          <span style={{ color: 'var(--nc-primary)' }}>AI</span>
        </span>
      )}
    </div>
  );
}
