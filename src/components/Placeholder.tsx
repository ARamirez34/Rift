export function Placeholder({ title, icon, step, children }: { title: string; icon: string; step: number; children?: React.ReactNode }) {
  return (
    <section className="screen">
      <h1 className="screen-title">{title}</h1>
      <div className="card placeholder">
        <div className="placeholder-icon" aria-hidden>
          {icon}
        </div>
        <p>{children}</p>
        <span className="chip">Arrives in step {step}</span>
      </div>
    </section>
  );
}
