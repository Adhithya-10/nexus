// Shown only during a client-side navigation while an app page's code arrives (the first load of a page is
// server-rendered in full). Same background as the app shell so nothing flashes.
export default function PageLoading({ label }: { readonly label: string }) {
  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-[var(--bg)] text-[14px] text-[var(--muted)]" role="status" aria-live="polite">
      Loading {label}…
    </div>
  );
}
