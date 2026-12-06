import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio } from '@/arena/audio';
import { SOUNDTRACK, SOUNDTRACK_COUNT } from '@/arena/soundtrack';
import SoundtrackTrack from '@/components/arena/SoundtrackTrack';
import '@/styles/arena.css';

export default function Soundtrack() {
  const [playing, setPlaying] = useState(null);

  useEffect(() => {
    audio.init();
    return () => audio.stopMusic();
  }, []);

  const play = (id) => {
    audio.play(id);
    setPlaying(id);
  };
  const stop = () => {
    audio.stopMusic();
    setPlaying(null);
  };

  return (
    <div className="arena-shell snd-shell">
      <section className="arena-section">
        <div className="arena-section-head">
          <h2 role="heading" aria-level={1}>SOUNDTRACK // {SOUNDTRACK_COUNT} COMPOSITIONS</h2>
          <div className="snd-actions">
            {playing && <button type="button" className="abtn abtn-sm" onClick={stop}>STOP</button>}
            <Link to="/Arena" className="abtn abtn-sm">BACK TO ARENA</Link>
          </div>
        </div>

        <p className="snd-intro">
          Every track below is composed in code and synthesised live in the browser: chord progression,
          bassline, arpeggio, pad and percussion are defined per track and scheduled sample-accurately.
          Nothing is sampled or streamed, and each loop is four bars long, so a track repeats without a seam.
          Play each one on its own to judge it.
        </p>

        <ul className="snd-list">
          {SOUNDTRACK.map((track) => (
            <SoundtrackTrack
              key={track.id}
              track={track}
              playing={playing === track.id}
              onPlay={() => play(track.id)}
              onStop={stop}
            />
          ))}
        </ul>

        <p className="snd-note">
          What this is, plainly: procedural game loops built from oscillators and filtered noise, mixed
          through a single compressor and a short feedback delay. They are original and they are produced
          for these games, but they are not studio recordings with tracked instruments, and they should be
          judged as loops rather than as released music.
        </p>
      </section>
    </div>
  );
}