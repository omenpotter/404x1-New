import React from 'react';
import { createPageUrl } from '@/utils';

const METHODS = [
  {
    label: 'X / Twitter',
    handle: '@rkbehelvi',
    body: 'Fastest way to reach the builder behind 404X1. Questions, announcements and partnership messages.',
    href: 'https://x.com/rkbehelvi',
    external: true,
  },
  {
    label: 'Telegram',
    handle: '404X1 community',
    body: 'Live chat with members and moderators. Use it for mute or ban appeals and anything that needs a person.',
    href: 'https://t.me/+jpYK0gMfA5o1MGFk',
    external: true,
  },
];

export default function Contact() {
  return (
    <div className="ds-page ct">
      <style>{`
        .ct { max-width: 880px; }
        .ct-title { color: var(--green); margin: 10px 0 12px; }
        .ct-lede { color: var(--text-dim); font-size: 16px; line-height: 1.7; margin: 0 0 26px; }
        .ct-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
        .ct-card { padding: 22px 24px; display: flex; flex-direction: column; gap: 8px; }
        .ct-card h2 { font-family: var(--font-display); font-size: 15px; letter-spacing: .1em; text-transform: uppercase; color: var(--cyan); margin: 0; }
        .ct-handle { font-family: var(--font-mono); font-size: 13px; color: var(--green); }
        .ct-card p { color: var(--text-dim); font-size: 14.5px; line-height: 1.7; margin: 0; flex: 1; }
        .ct-card a.go { align-self: flex-start; margin-top: 4px; }
        .ct-note { margin-top: 18px; color: var(--text-dim); font-size: 13.5px; line-height: 1.7; }
        .ct-note a { color: var(--cyan); }
      `}</style>

      <p className="ds-eyebrow">CONTACT</p>
      <h1 className="ds-h1 ct-title">Contact 404X1</h1>
      <p className="ct-lede">Talk to the team and the community behind 404X1.</p>

      <div className="ct-grid">
        {METHODS.map(m => (
          <section key={m.label} className="ds-glass ct-card">
            <h2>{m.label}</h2>
            <span className="ct-handle">{m.handle}</span>
            <p>{m.body}</p>
            <a className="ds-btn go" href={m.href} target="_blank" rel="noopener noreferrer">Open {m.label} ↗</a>
          </section>
        ))}
        <section className="ds-glass ct-card">
          <h2>Docs</h2>
          <span className="ct-handle">Self-serve answers</span>
          <p>How the token, Reputation Points, roles and chat rules work, answered without waiting for a reply.</p>
          <a className="ds-btn ghost go" href={createPageUrl('Docs')}>Read the docs</a>
        </section>
      </div>

      <p className="ct-note">
        There is no contact form on this site. The X account and the Telegram group are the supported channels, and
        the <a href={createPageUrl('Docs')}>docs</a> cover most questions about the token and the platform.
      </p>
    </div>
  );
}