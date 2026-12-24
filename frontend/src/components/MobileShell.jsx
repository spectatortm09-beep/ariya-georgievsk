export function MobileShell({ theme = 'classic', children }) {
  return (
    <div
      data-theme={theme}
      className="min-h-screen w-full transition-colors duration-300"
      style={{ backgroundColor: 'var(--desktop-backdrop)' }}
    >
      <div
        className="safe-pt relative mx-auto flex min-h-screen w-full max-w-[480px] flex-col shadow-xl transition-colors duration-300"
        style={{
          backgroundColor: 'var(--bg-primary)',
          color: 'var(--text-primary)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
