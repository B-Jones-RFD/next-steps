import type { Stats } from "../../domain/stats.js";

const Stat = ({ value, label }: { value: string | number; label: string }) => (
  <li className="stat">
    <span className="stat-value">{value}</span>
    <span className="stat-label">{label}</span>
  </li>
);

/** The progress panel. */
export const StatsPanel = ({ stats }: { stats: Stats }) => (
  <section id="stats" className="stats" aria-label="Progress">
    <ul className="stat-list">
      <Stat value={stats.total} label="total" />
      <Stat value={stats.active} label="active" />
      <Stat value={stats.done} label="done" />
      <Stat value={`${stats.percent}%`} label="complete" />
      <Stat value={stats.overdue} label="overdue" />
    </ul>
    <div
      className="meter"
      role="progressbar"
      aria-label="Complete"
      aria-valuenow={stats.percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${stats.percent}%` }} />
    </div>
  </section>
);
