export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#153C32" />
      <path
        d="M9 22.5C12.5 16.5 16.5 13 24.5 11.5C23 18.5 19.5 23.5 13 25C11.4 25.35 9.8 24.1 9 22.5Z"
        fill="#D9E5DC"
      />
      <path
        d="M12.5 23.5C15.5 20.5 18.5 17.5 22.5 14"
        stroke="#153C32"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="25.5" cy="24.5" r="2.75" fill="#E7A64B" />
    </svg>
  );
}
