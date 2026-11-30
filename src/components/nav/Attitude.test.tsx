import React from 'react';
import { render, screen } from '@testing-library/react';
import Attitude, { attitudeScale } from './Attitude';

it('a horizon behind the HUD: tilted by the bank, moved by the flight path, said to be from the GPS', () => {
  render(<Attitude speedKt={98} altFt={2500} vsFpm={500} trackDeg={90} bankDeg={20} turnDps={3} pathDeg={3} scale={0.5}/>);
  const horizon = screen.getByTestId('attitude-horizon');
  // Sky and ground turn against the bank; a climb lowers the horizon (6 px per degree, at half size).
  expect(horizon.style.transform).toBe('rotate(-20deg) translateY(9px)');
  expect(screen.getByText('GPS · no gyro')).toBeInTheDocument();
  expect(screen.getByText('20° R')).toBeInTheDocument();
});

it('fits the HUD to the box', () => {
  expect(attitudeScale(152, 135, 0.3, 1)).toBeCloseTo(0.46, 2); // the height limits it: 135 × 0.92 / 270
  expect(attitudeScale(2000, 2000, 0.8, 1.8)).toBe(1.8);
});

test('on a phone the climb bar beside the altitude fits on the screen too', () => {
  // It ends 160 px from the centre, at scale 1.
  [375, 390, 430].forEach(w => expect(160 * attitudeScale(w, 600, 0.8, 1.8)).toBeLessThanOrEqual(w / 2));
});
