import React from 'react';
import { Link } from 'react-router-dom';

const ART = {
  snake: (
    <svg viewBox="0 0 300 130" aria-hidden="true">
      <defs>
        <linearGradient id="snk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00ff88" />
          <stop offset="100%" stopColor="#007a44" />
        </linearGradient>
      </defs>
      <g stroke="url(#snk)" strokeWidth="10" strokeLinecap="round" fill="none" opacity="0.95">
        <path d="M40 100 H90 V60 H150 V95 H210 V45" />
      </g>
      <circle cx="210" cy="45" r="9" fill="#e8fff1" />
      <circle cx="252" cy="82" r="6" fill="#00ff88">
        <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />
      </circle>
      <circle cx="120" cy="30" r="3.5" fill="#4fe3ff" opacity="0.8" />
      <circle cx="176" cy="108" r="2.5" fill="#00ff88" opacity="0.6" />
    </svg>
  ),
  merge: (
    <svg viewBox="0 0 300 130" aria-hidden="true">
      <g fontFamily="Chakra Petch, sans-serif" fontWeight="800" textAnchor="middle">
        <rect x="26" y="26" width="52" height="52" rx="6" fill="#0f2a1d" stroke="#1d6b45" />
        <text x="52" y="60" fill="#7dffb8" fontSize="20">2</text>
        <rect x="88" y="26" width="52" height="52" rx="6" fill="#10334a" stroke="#227f92" />
        <text x="114" y="60" fill="#4fe3ff" fontSize="20">8</text>
        <rect x="150" y="26" width="52" height="52" rx="6" fill="#2a2a6b" stroke="#4a4ac4" />
        <text x="176" y="60" fill="#a9b6ff" fontSize="20">64</text>
        <rect x="212" y="26" width="62" height="52" rx="6" fill="#5c2a12" stroke="#b86a2a" />
        <text x="243" y="60" fill="#ffc98a" fontSize="18">2048</text>
        <rect x="88" y="88" width="52" height="30" rx="5" fill="#0d1510" stroke="#1d2b22" />
        <text x="114" y="108" fill="#5bffa8" fontSize="14">4</text>
        <rect x="150" y="88" width="52" height="30" rx="5" fill="#0d1510" stroke="#1d2b22" />
        <text x="176" y="108" fill="#82998b" fontSize="14">2</text>
      </g>
      <circle cx="243" cy="52" r="26" fill="none" stroke="#ffb020" strokeWidth="1" opacity="0.5">
        <animate attributeName="r" values="22;34;22" dur="3s" repeatCount="indefinite" />
      </circle>
    </svg>
  ),
  duel: (
    <svg viewBox="0 0 300 130" aria-hidden="true">
      <g stroke="#1d2b22" strokeWidth="1">
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => (
            <rect key={`${r}-${c}`} x={96 + c * 36} y={16 + r * 36} width="34" height="34" rx="4" fill="#081009" />
          ))
        )}
      </g>
      <g fontFamily="Chakra Petch, sans-serif" fontWeight="800" fontSize="22" textAnchor="middle">
        <text x="113" y="42" fill="#00ff88">4</text>
        <text x="149" y="78" fill="#a974ff">0</text>
        <text x="185" y="42" fill="#00ff88">4</text>
        <text x="149" y="42" fill="#00ff88">4</text>
      </g>
      <line x1="96" y1="34" x2="200" y2="34" stroke="#00ff88" strokeWidth="1.5" opacity="0.7">
        <animate attributeName="opacity" values="0.15;0.85;0.15" dur="2.4s" repeatCount="indefinite" />
      </line>
      <text x="248" y="72" fill="#82998b" fontFamily="JetBrains Mono, monospace" fontSize="9" letterSpacing="2">VICTORY</text>
      <text x="248" y="86" fill="#00ff88" fontFamily="JetBrains Mono, monospace" fontSize="9" letterSpacing="2">FOUND</text>
    </svg>
  ),
  nocross: (
    <svg viewBox="0 0 300 130" aria-hidden="true">
      <g stroke="#1d2b22" strokeWidth="0.7" opacity="0.7">
        {Array.from({ length: 6 }).map((_, i) => (
          <line key={`v${i}`} x1={70 + i * 30} y1="14" x2={70 + i * 30} y2="116" />
        ))}
        {Array.from({ length: 5 }).map((_, i) => (
          <line key={`h${i}`} x1="70" y1={14 + i * 25} x2="220" y2={14 + i * 25} />
        ))}
      </g>
      <path d="M100 39 V89 H160 V39" fill="none" stroke="#00ff88" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      <path d="M130 64 H190 V114" fill="none" stroke="#a974ff" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      <path d="M190 64 H220 V89" fill="none" stroke="#4fe3ff" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      <circle cx="100" cy="39" r="5" fill="#00ff88" />
      <circle cx="160" cy="39" r="5" fill="#00ff88" />
      <circle cx="130" cy="64" r="5" fill="#a974ff" />
      <circle cx="190" cy="114" r="5" fill="#a974ff" />
      <circle cx="220" cy="89" r="5" fill="#4fe3ff" />
      <circle cx="190" cy="64" r="5" fill="#4fe3ff" />
    </svg>
  )
};

export default function GameCard({ game, label, tagline, to, meta, tag }) {
  return (
    <Link to={to} className="acard" aria-label={`Play ${label}`}>
      <div className="acard-art">
        {tag && <span className="acard-tag">{tag}</span>}
        {ART[game]}
      </div>
      <div className="acard-body">
        <h3 className="acard-name">{label}</h3>
        <p className="acard-tagline">{tagline}</p>
        <div className="acard-meta">{meta}</div>
      </div>
    </Link>
  );
}