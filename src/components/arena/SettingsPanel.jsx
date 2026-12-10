import React, { useEffect, useState } from 'react';
import { audio, TRACKS } from '@/arena/audio';
import { loadSettings, saveSettings } from '@/arena/settings';

/** @param {{ onChange?: (settings: object) => void }} props */
export default function SettingsPanel({ onChange }) {
  const [settings, setSettings] = useState(loadSettings);
  const [track, setTrack] = useState('arena_lobby');

  useEffect(() => {
    audio.setSettings(settings);
    saveSettings(settings);
    if (onChange) onChange(settings);
  }, [settings, onChange]);

  const update = (patch) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <div className="apanel">
      <div className="apanel-head"><h3>AUDIO &amp; SETTINGS</h3></div>

      <div className="setting-row">
        <label htmlFor="vol-master">MASTER VOLUME</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input id="vol-master" type="range" min="0" max="1" step="0.05" value={settings.master}
            onChange={(e) => update({ master: Number(e.target.value) })} />
          <span className="setting-val">{Math.round(settings.master * 100)}%</span>
        </div>
      </div>

      <div className="setting-row">
        <label htmlFor="vol-music">MUSIC</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input id="vol-music" type="range" min="0" max="1" step="0.05" value={settings.music}
            onChange={(e) => update({ music: Number(e.target.value) })} />
          <span className="setting-val">{Math.round(settings.music * 100)}%</span>
        </div>
      </div>

      <div className="setting-row">
        <label htmlFor="vol-sfx">SOUND EFFECTS</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input id="vol-sfx" type="range" min="0" max="1" step="0.05" value={settings.sfx}
            onChange={(e) => update({ sfx: Number(e.target.value) })} />
          <span className="setting-val">{Math.round(settings.sfx * 100)}%</span>
        </div>
      </div>

      <div className="setting-row">
        <label htmlFor="mute">MUTE EVERYTHING</label>
        <input id="mute" type="checkbox" checked={settings.muted} onChange={(e) => update({ muted: e.target.checked })} />
      </div>

      <div className="setting-row">
        <label htmlFor="motion">REDUCE MOTION</label>
        <input id="motion" type="checkbox" checked={settings.reducedMotion} onChange={(e) => update({ reducedMotion: e.target.checked })} />
      </div>

      <div className="setting-row">
        <label htmlFor="preview">PREVIEW TRACK</label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            id="preview"
            value={track}
            onChange={(e) => { setTrack(e.target.value); audio.play(e.target.value); }}
            style={{ background: '#0a1310', color: '#e8fff1', border: '1px solid #1d2b22', borderRadius: 4, padding: '5px 8px', fontFamily: 'JetBrains Mono, monospace', fontSize: 10 }}
          >
            {Object.entries(TRACKS).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)}
          </select>
          <button type="button" className="abtn abtn-ghost abtn-sm" onClick={() => audio.stopMusic()}>STOP</button>
        </div>
      </div>

      <p className="hint" style={{ marginTop: 10 }}>
        {Object.keys(TRACKS).length} original tracks, synthesised live in your browser. Nothing is downloaded.
        {' '}Background music follows the speaker button in the header; sound effects are controlled here.
      </p>
    </div>
  );
}