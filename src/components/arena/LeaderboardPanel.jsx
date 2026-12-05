import React, { useEffect, useState } from 'react';
import { arenaLeaderboard } from '@/arena/api';
import { GAME_LABEL } from '@/arena/catalog';

const GAMES = ['snake', 'merge', 'duel', 'nocross'];
const PERIODS = [
  { id: 'daily', label: 'TODAY' },
  { id: 'weekly', label: 'WEEK' },
  { id: 'all', label: 'ALL TIME' }
];

export default function LeaderboardPanel({ initialGame = 'snake' }) {
  const [game, setGame] = useState(initialGame);
  const [period, setPeriod] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    arenaLeaderboard(game, { period, limit: 10 })
      .then((res) => { if (alive) setData(res); })
      .catch(() => { if (alive) setData({ entries: [], personal: null }); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [game, period]);

  return (
    <div className="apanel">
      <div className="apanel-head">
        <h3>LEADERBOARD</h3>
        <div className="tabs">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" className="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 10 }}>
        {GAMES.map((g) => (
          <button key={g} type="button" className="tab" aria-selected={game === g} onClick={() => setGame(g)}>
            {GAME_LABEL[g]}
          </button>
        ))}
      </div>

      {loading && <div className="apanel-empty">Loading…</div>}
      {!loading && data?.entries?.length === 0 && <div className="apanel-empty">No verified runs in this period yet.</div>}
      {!loading && (data?.entries || []).map((e) => (
        <div key={`${e.rank}-${e.player_id}`} className="lb-row">
          <span className="lb-rank">{String(e.rank).padStart(2, '0')}</span>
          <span className="lb-name">{e.username}</span>
          <span className="lb-score">{Number(e.score).toLocaleString()}</span>
          <span className="lb-mode">{e.mode}</span>
        </div>
      ))}

      {data?.personal && (
        <div className="lb-row lb-me" style={{ marginTop: 8, borderTop: '1px solid #1d2b22' }}>
          <span className="lb-rank">{String(data.personal.rank).padStart(2, '0')}</span>
          <span className="lb-name">Your best</span>
          <span className="lb-score">{Number(data.personal.score).toLocaleString()}</span>
          <span className="lb-mode">YOU</span>
        </div>
      )}
    </div>
  );
}