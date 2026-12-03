type RouteLoadingProps = {
  label: string;
  variant?: "app" | "host" | "play";
};

export function RouteLoading({ label, variant = "app" }: RouteLoadingProps) {
  return (
    <main className={`route-loading loading-${variant}`} aria-busy="true" aria-label={label}>
      {variant === "host" && (
        <aside className="loading-sidebar" aria-hidden="true">
          <span className="loading-brand" />
          <span className="loading-nav-item" />
          <span className="loading-nav-item short" />
        </aside>
      )}
      <div className="loading-content">
        <div className="loading-topline"><span /><i /></div>
        <div className="loading-heading"><span /><b /><span className="short" /></div>
        <div className="loading-cards">
          <span /><span /><span />
        </div>
        <p className="loading-label"><i />{label}</p>
      </div>
    </main>
  );
}
