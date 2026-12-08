import React from 'react';

/**
 * One reward group: a title, an optional note and its events with amounts.
 * Amounts are shown as configured, with the active state stated once for the whole page.
 */
export default function RewardEventTable({ title, note, rows }) {
  if (!rows?.length) return null;
  return (
    <section className="arena-section">
      <div className="arena-section-head">
        <h2>{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      <div className="overflow-hidden rounded border border-border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">{title} reward amounts</caption>
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">Event</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">RP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border/60 last:border-0">
                <td className="px-4 py-2 text-foreground">{r.label}</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-foreground">{r.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}