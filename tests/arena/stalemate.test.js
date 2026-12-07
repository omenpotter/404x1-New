import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import StalemateScreen from '../../src/components/arena/StalemateScreen.jsx';

const render = (props) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(StalemateScreen, { modeLabel: 'X', boardLabel: '3×3', movesPlayed: 9, ...props })));

describe('STALEMATE screen', () => {
  it('shows the headline copy, rematch and return to arena, with a status heading', () => {
    const h = render({ variant: 'classic', scores: [0, 0], onRematch: () => {} });
    for (const t of ['STALEMATE', 'NO WINNER FOUND', 'Two minds. Equal power.', 'REMATCH', 'RETURN TO ARENA', 'DRAW', 'Moves played']) expect(h).toContain(t);
    expect(h).toContain('role="status"'); expect(h).not.toContain('Final score'); // no score line for a classic draw
  });
  it('sequence draws show the final scores; 0-0 is explained, equal non-zero scores too', () => {
    const z = render({ variant: 'sequence', scores: [0, 0] }); expect(z).toContain('Final score 0 to 0'); expect(z).toContain('A completed board with no sequences');
    const e = render({ variant: 'sequence', scores: [3, 3] }); expect(e).toContain('Final score 3 to 3'); expect(e).toContain('Equal sequence scores'); expect(e).toContain('3 · 3');
  });
  it('rated draws show the rating change as half a result; unrated draws show no rating line; no RP is mentioned', () => {
    const r = render({ variant: 'classic', scores: [0, 0], rated: true, ratingDelta: -4 }); expect(r).toContain('-4'); expect(r).toContain('draw = ½ result');
    expect(render({ variant: 'classic', scores: [0, 0], rated: false })).not.toContain('Rating');
    expect(r).not.toMatch(/\bRP\b/);
  });
});
