import React from 'react';

const TIER_COLOR = { bronze: '#c08a4a', silver: '#9fb4c7', gold: '#ffb020', platinum: '#a974ff' };

export default function AchievementsPanel({ achievements = [], totals }) {
  const unlocked = achievements.filter((a) => a.unlocked);
  const shown = achievements.slice(0, 12);

  return (
    <div className="apanel">
      <div className="apanel-head">
        <h3>ACHIEVEMENTS</h3>
        <span className="hint">
          {totals ? `${totals.achievements}/${totals.achievement_total}` : `${unlocked.length}/${achievements.length}`}
        </span>
      </div>

      {achievements.length === 0 && <div className="apanel-empty">Sign in to track achievements.</div>}

      <div className="ach-grid">
        {shown.map((a) => (
          <div key={a.slug} className={`ach ${a.unlocked ? 'unlocked' : 'locked'}`} title={a.description}>
            <b style={{ color: a.unlocked ? TIER_COLOR[a.tier] || '#00ff88' : undefined }}>{a.name}</b>
            {a.description}
          </div>
        ))}
      </div>

      <p className="hint" style={{ marginTop: 10 }}>Achievements never award RP. They are records, not payments.</p>
    </div>
  );
}