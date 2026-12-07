import React from 'react';
import { Play, Square } from 'lucide-react';
import { LOOP_BARS, formatDuration } from '@/arena/soundtrack';

export default function SoundtrackTrack({ track, playing, onPlay, onStop }) {
  return (
    <li className="snd-track">
      <div className="snd-head">
        <span className="snd-num" aria-hidden="true">{track.index}</span>
        <div className="snd-title">
          <h3 role="heading" aria-level={2}>{track.name}</h3>
          {track.workingTitle && <p className="snd-working">Working title: {track.workingTitle}</p>}
          <p>{track.style}</p>
        </div>
        <button
          type="button"
          className={`abtn abtn-sm${playing ? ' abtn-primary' : ''}`}
          aria-pressed={playing}
          aria-label={`${playing ? 'Stop' : 'Play'} ${track.name}`}
          onClick={() => (playing ? onStop() : onPlay())}
        >
          {playing ? <><Square size={12} aria-hidden="true" /> STOP</> : <><Play size={12} aria-hidden="true" /> PLAY</>}
        </button>
      </div>
      <dl className="snd-meta">
        <div><dt>TEMPO</dt><dd>{track.bpm} BPM</dd></div>
        <div><dt>LOOP</dt><dd>{formatDuration(track.seconds)} · {LOOP_BARS} bars</dd></div>
        <div><dt>SOURCE</dt><dd>{track.source}</dd></div>
        <div><dt>VOICES</dt><dd>{track.voices}</dd></div>
        <div><dt>PLAYS IN</dt><dd>{track.uses.length ? track.uses.join(' · ') : 'Not mapped to a mode'}</dd></div>
      </dl>
    </li>
  );
}