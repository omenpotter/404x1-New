import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { audio } from '@/arena/audio';
import { SOUNDTRACK, SOUNDTRACK_COUNT } from '@/arena/soundtrack';
import { ALBUM, MANIFEST } from '@/arena/soundtrackManifest';

const DELIVERED = MANIFEST.filter((t) => t.supplied).length;
import SoundtrackTrack from '@/components/arena/SoundtrackTrack';
import '@/styles/arena.css';

export default function Soundtrack() {
  const [playing, setPlaying] = useState(null);
  const [musicOn, setMusicOn] = useState(audio.musicOn);
  useEffect(() => { const off = audio.subscribe(setMusicOn); return () => { off(); }; }, []);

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
          <h2 role="heading" aria-level={1}>SOUNDTRACK // {SOUNDTRACK_COUNT} TRACKS</h2>
          <div className="snd-actions">
            {playing && <button type="button" className="abtn abtn-sm" onClick={stop}>STOP</button>}
            <Link to="/Arena" className="abtn abtn-sm">BACK TO ARENA</Link>
          </div>
        </div>

        {!musicOn && (
          <p className="hint" role="status" data-music-off-notice>
            Background music is OFF, so previews are silent. Turn it on with the speaker button in the header.
          </p>
        )}

        <dl className="snd-album">
          <div><dt>ALBUM</dt><dd>{ALBUM.title}</dd></div>
          <div><dt>ARTIST</dt><dd>{ALBUM.artist}</dd></div>
          <div><dt>PUBLISHER</dt><dd>{ALBUM.publisher}</dd></div>
        </dl>

        <p className="snd-intro">
          The album is {ALBUM.tracks} original recordings by {ALBUM.artist}. Each track is assigned to the modes it was
          written for, and a mode always plays the same track, so the music is part of how a game feels rather than
          background filler. Play any track below to hear what that mode sounds like.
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
          {DELIVERED === ALBUM.tracks
            ? `All ${ALBUM.tracks} recorded masters are on the site and play as delivered. If a file cannot load, the track falls back to its procedural composition, synthesised in the browser from the same chords, bassline, arpeggio and percussion, so the music never stops.`
            : `${DELIVERED} of ${ALBUM.tracks} recorded masters are on the site. The others play their procedural composition, synthesised in the browser from the same chords, bassline, arpeggio and percussion the recording was written from, until their masters are added.`}
        </p>
      </section>
    </div>
  );
}