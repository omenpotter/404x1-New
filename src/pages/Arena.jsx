import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { audio } from '@/arena/audio';
import { arenaDaily, arenaProfile } from '@/arena/api';
import { GAME_LABEL, GAME_ROUTE, GAME_TAGLINE, MODE_LABEL, lastPlayed } from '@/arena/catalog';
import GameCard from '@/components/arena/GameCard';
import LeaderboardPanel from '@/components/arena/LeaderboardPanel';
import AchievementsPanel from '@/components/arena/AchievementsPanel';
import SettingsPanel from '@/components/arena/SettingsPanel';
const HowToPlay = React.lazy(() => import('@/components/arena/HowToPlay'));
import '@/styles/arena.css';

function getUser() {
  try { return JSON.parse(localStorage.getItem('404x1_user') || 'null'); } catch { return null; }
}

export default function Arena() {
  const [user, setUser] = useState(getUser);
  const [profile, setProfile] = useState(null);
  const [daily, setDaily] = useState(null);
  const [last, setLast] = useState(lastPlayed);
  const [guide, setGuide] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    audio.play('arena_main');
    const onAuth = () => setUser(getUser());
    window.addEventListener('userAuthChanged', onAuth);
    return () => window.removeEventListener('userAuthChanged', onAuth);
  }, []);

  useEffect(() => {
    let alive = true;
    arenaDaily().then((res) => { if (alive) setDaily(res); }).catch(() => {});
    if (user) {
      arenaProfile().then((res) => { if (alive) setProfile(res); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [user]);

  useEffect(() => {
    const onFocus = () => setLast(lastPlayed());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const connect = () => window.dispatchEvent(new CustomEvent('open_wallet_modal'));
  const best = (game) => (profile?.games || []).find((g) => g.game === game)?.best_score || 0;

  const cards = [
    { game: 'snake', tag: '01', meta: <><span>BEST <b>{best('snake').toLocaleString()}</b></span><span>4 MODES</span></> },
    { game: 'merge', tag: '02', meta: <><span>BEST <b>{best('merge').toLocaleString()}</b></span><span>5 MODES</span></> },
    { game: 'duel', tag: '03', meta: <><span>RATING <b>{profile?.totals?.rating || 1000}</b></span><span>ONLINE</span></> },
    { game: 'nocross', tag: '04', meta: <><span>LEVELS <b>{profile?.totals?.levels_completed || 0}</b></span><span>700</span></> }
  ];

  return (
    <div className="arena-shell">
      <section className="arena-hero">
        <div className="arena-hero-grid" aria-hidden="true" />
        <span className="arena-eyebrow">404 ARENA // SYSTEM ONLINE</span>
        <h1 className="arena-title">GAME OVER<br /><span>NOT FOUND.</span></h1>
        <p className="arena-tagline">PLAY. CHALLENGE. DOMINATE.</p>
        <div className="arena-hero-actions">
          {user ? (
            <>
              <Link to="/Arena/Snake" className="abtn abtn-primary" onClick={() => audio.sfx('start')}>PLAY NOW</Link>
              <Link to="/Arena/Duel" className="abtn" onClick={() => audio.sfx('ui_click')}>CHALLENGE A PLAYER</Link>
            </>
          ) : (
            <button type="button" className="abtn abtn-primary" onClick={connect}>CONNECT TO PLAY</button>
          )}
          <Link to="/Arena/Rewards" className="abtn" onClick={() => audio.sfx('ui_click')}>REWARDS</Link>
          <Link to="/Arena/Soundtrack" className="abtn" onClick={() => audio.sfx('ui_click')}>SOUNDTRACK</Link>
        </div>
        <div className="arena-hero-meta">
          <span>RUNS <b>{profile?.totals?.runs ?? 0}</b></span>
          <span>DAILY STREAK <b>{profile?.totals?.daily_streak ?? 0}</b></span>
          <span>ACHIEVEMENTS <b>{profile?.totals?.achievements ?? 0}/{profile?.totals?.achievement_total ?? 0}</b></span>
          <span>RATING <b>{profile?.totals?.rating ?? 1000}</b></span>
        </div>
      </section>

      <section className="arena-section">
        <div className="arena-section-head">
          <h2>FOUR GAMES. ONE IDENTITY.</h2>
          {!user && <span className="hint">Connect your wallet to save scores</span>}
          <button type="button" className="abtn abtn-sm" onClick={() => setGuide(true)} aria-haspopup="dialog">HOW TO PLAY · ALL GAMES</button>
        </div>
        {guide && <React.Suspense fallback={null}><HowToPlay game="snake" onClose={() => setGuide(false)} onStartTutorial={(g) => { setGuide(false); navigate(`${GAME_ROUTE[g]}?tutorial=1`); }} /></React.Suspense>}
        <div className="acard-grid">
          {cards.map((c) => (
            <GameCard
              key={c.game}
              game={c.game}
              label={GAME_LABEL[c.game]}
              tagline={GAME_TAGLINE[c.game]}
              to={GAME_ROUTE[c.game]}
              meta={c.meta}
              tag={c.tag}
            />
          ))}
        </div>
      </section>

      {last && (
        <section className="arena-section">
          <div className="arena-section-head">
            <h2>CONTINUE PLAYING</h2>
            <Link to={GAME_ROUTE[last.game]}>RESUME</Link>
          </div>
          <div className="apanel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontFamily: 'Chakra Petch, sans-serif', fontSize: 18, fontWeight: 800 }}>{GAME_LABEL[last.game]}</div>
              <div className="hint">{MODE_LABEL[last.mode] || last.mode} · {String(last.difficulty || '').toUpperCase()}</div>
            </div>
            <Link to={GAME_ROUTE[last.game]} className="abtn abtn-sm">RESUME RUN</Link>
          </div>
        </section>
      )}

      <section className="arena-section">
        <div className="arena-section-head">
          <h2>DAILY CHALLENGES</h2>
          <span className="hint">{daily?.day || '—'} · resets 00:00 UTC</span>
        </div>
        <div className="apanel">
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {(daily?.challenges || []).map((c) => (
              <div key={c.game} className="stat">
                <b style={{ fontSize: 14, letterSpacing: 0.5 }}>{GAME_LABEL[c.game]}</b>
                <span>{c.completed ? 'COMPLETED TODAY' : 'NOT PLAYED'}</span>
                <Link to={GAME_ROUTE[c.game]} className="abtn abtn-ghost abtn-sm" style={{ marginTop: 8 }}>PLAY DAILY</Link>
              </div>
            ))}
            {!daily && <div className="apanel-empty">Loading challenges…</div>}
          </div>
        </div>
      </section>

      <section className="arena-panels">
        <LeaderboardPanel />
        <AchievementsPanel achievements={profile?.achievements || []} totals={profile?.totals} />
        <SettingsPanel />
      </section>

      <section className="arena-section">
        <div className="arena-section-head"><h2>MULTIPLAYER ACTIVITY</h2></div>
        <div className="apanel">
          {(profile?.matches || []).length === 0 && <div className="apanel-empty">No finished online matches yet. Open 404 and create a room.</div>}
          {(profile?.matches || []).map((m) => {
            const result = m.winner_index === -2 ? 'DRAW' : m.winner_index === m.seat ? 'WIN' : 'LOSS';
            const color = result === 'WIN' ? '#00ff88' : result === 'LOSS' ? '#ff4560' : '#ffb020';
            return (
              <div key={m.id} className="lb-row">
                <span className="lb-rank" style={{ color }}>{result}</span>
                <span className="lb-name">{MODE_LABEL[m.mode] || m.mode}</span>
                <span className="lb-mode">{m.rated ? 'RATED' : 'CASUAL'}</span>
                <span className="lb-score">{new Date(m.ended_at).toLocaleDateString()}</span>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="arena-section">
        <p className="hint" style={{ maxWidth: 720, lineHeight: 1.7 }}>
          404 ARENA — four games, one account, both networks. Scores are validated by the server before they
          reach a leaderboard. Gaming rewards are not active: nothing here awards RP.
        </p>
      </footer>
    </div>
  );
}