import React from 'react';
import { render, screen } from '@testing-library/react';
import DebriefPack from './DebriefPack';
import type { TrackPoint } from '../../api/backend';

// 40 fixes 5 s apart from 15:06Z: a short hop, airborne 15:06:10Z to 15:09:05Z.
const t0 = Date.UTC(2026, 11, 15, 15, 6);
const points: TrackPoint[] = Array.from({ length: 40 }, (_, i) => ({ lat: 59.59 - i * 0.006, lon: 16.63 + i * 0.033, altFt: i < 3 || i > 36 ? 50 : 3000, at: t0 + i * 5000 }));
const times = { offBlock: '2026-12-15T15:06:00Z', takeoff: '2026-12-15T15:06:10Z', landing: '2026-12-15T15:09:05Z', onBlock: '2026-12-15T15:09:15Z', landings: 1 };
const close = jest.fn();

test('a demo flight\'s debrief says it was sped up and gives no ground speed', () => {
  render(<DebriefPack name="Demo" points={points} times={times} planned={[]} demo onClose={close}/>);
  expect(screen.getByText(/DEMO FLIGHT \(sped up: not real times\)/)).toBeInTheDocument();
  expect(screen.getByTestId('debrief-ground-speed')).toHaveTextContent('not measured in a demo');
});

test('a real flight keeps its ground speed', () => {
  render(<DebriefPack name="Real" points={points} times={times} planned={[]} onClose={close}/>);
  expect(screen.getByTestId('debrief-ground-speed')).toHaveTextContent(/\d+ kt highest/);
  expect(screen.getByTestId('debrief-ground-speed')).not.toHaveTextContent('not measured');
});
