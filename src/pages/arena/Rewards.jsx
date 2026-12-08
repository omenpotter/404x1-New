import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { arenaRewards } from '@/arena/api';
import { GAME_LABEL, MODE_LABEL } from '@/arena/catalog';
import RewardEventTable from '@/components/arena/RewardEventTable';
import '@/styles/arena.css';

const GAMES = ['snake', 'merge', 'duel', 'nocross'];

function Bar({ label, value, cap }) {
  const pct = cap > 0 ? Math.min(100, Math.round((value / cap) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-foreground">{value} / {cap} RP</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={cap} aria-label={label}>
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function Rewards() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    arenaRewards().then((d) => { if (alive) setData(d); }).catch((e) => { if (alive) setError(e.message || 'Could not load rewards'); });
    return () => { alive = false; };
  }, []);

  const groups = useMemo(() => {
    const events = data?.events || [];
    const by = (trigger) => events.filter((e) => e.trigger === trigger);
    const modeRows = (trigger) => GAMES.flatMap((game) => by(trigger)
      .filter((e) => e.game === game)
      .map((e) => ({ key: e.key, label: `${GAME_LABEL[game] || game} · ${MODE_LABEL[e.mode] || e.mode}`, amount: e.amount })));
    return {
      runs: modeRows('run_complete'),
      records: modeRows('personal_record'),
      wins: by('duel_win').map((e) => ({ key: e.key, label: `Rated win · ${MODE_LABEL[e.mode] || e.mode}`, amount: e.amount })),
      campaign: by('campaign_level').map((e) => ({ key: e.key, label: `${e.tier} tier`, amount: e.amount })),
      daily: by('daily_challenge').map((e) => ({ key: e.key, label: 'Daily challenge, first clear', amount: e.amount })),
      achievements: by('achievement').map((e) => ({ key: e.key, label: `${GAME_LABEL[e.game] || e.game} · ${e.slug.replace(/_/g, ' ')}`, amount: e.amount }))
    };
  }, [data]);

  if (error) {
    return <div className="arena-shell"><p className="arena-notice">{error}</p></div>;
  }
  if (!data) {
    return <div className="arena-shell"><div className="ds-spinner" role="status" aria-label="Loading rewards" /></div>;
  }

  const active = data.payouts_enabled === true;

  return (
    <div className="arena-shell">
      <section className="arena-hero">
        <div className="arena-hero-grid" aria-hidden="true" />
        <span className="arena-eyebrow">404 ARENA // REWARDS</span>
        <h1 className="arena-title">EARN<br /><span>REPUTATION.</span></h1>
        <p className="arena-tagline">EVERY MODE PAYS. EVERY RUN COUNTS.</p>
        <div className="arena-hero-actions">
          <Link to="/Arena" className="abtn" >BACK TO ARENA</Link>
          <Link to="/Arena/Snake" className="abtn abtn-primary">PLAY NOW</Link>
        </div>
        <div className="arena-hero-meta">
          <span>EVENTS <b>{data.configured_events}</b></span>
          <span>DAILY CAP <b>{data.caps.daily} RP</b></span>
          <span>WEEKLY CAP <b>{data.caps.weekly} RP</b></span>
        </div>
      </section>

      <section className="arena-section">
        <p className="arena-notice" role="status">
          <b>{data.label}.</b> {data.detail}
          {!active && ' No RP is being credited for gameplay yet, and RPX conversion is not available.'}
        </p>
        {data.progress ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Bar label="Today" value={data.progress.day_total} cap={data.caps.daily} />
            <Bar label="This week" value={data.progress.week_total} cap={data.caps.weekly} />
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Connect your wallet to see your own earning progress.</p>
        )}
        {data.deferred > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            {data.deferred} once-only reward{data.deferred === 1 ? '' : 's'} held because a cap was reached. They stay owed and are not shown as paid.
          </p>
        )}
      </section>

      <RewardEventTable title="RUN COMPLETION" note="One verified finished run per mode" rows={groups.runs} />
      <RewardEventTable title="PERSONAL RECORDS" note="A genuine improvement on your own best" rows={groups.records} />
      <RewardEventTable title="RATED VICTORIES" note="Rated online matches against a different human account" rows={groups.wins} />
      <RewardEventTable title="CAMPAIGN FIRST CLEARS" note="Once per canonical level, 100 levels per tier" rows={groups.campaign} />
      <RewardEventTable title="DAILY CHALLENGE" note="First clear of the UTC day's puzzle" rows={groups.daily} />
      <RewardEventTable title="ACHIEVEMENTS" note="Once per player, ever" rows={groups.achievements} />

      <section className="arena-section">
        <div className="arena-section-head"><h2>REWARD HISTORY</h2></div>
        {data.recent?.length ? (
          <ul className="text-sm text-muted-foreground">
            {data.recent.map((r, i) => (
              <li key={`${r.event_key}-${i}`} className="border-b border-border/60 py-2 last:border-0">
                <span className="text-foreground">{r.event_key}</span> · {r.amount} RP · {r.granted_at ? new Date(r.granted_at).toLocaleString() : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No rewards credited yet.</p>
        )}
      </section>

      <footer className="arena-section">
        <p className="text-xs text-muted-foreground">
          Rewards are earned in RP only. RPX does not exist yet: no token has been created, no conversion is available and no blockchain
          transaction is made from this page.
        </p>
      </footer>
    </div>
  );
}