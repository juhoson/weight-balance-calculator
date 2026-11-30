import React from 'react';
import { render, screen } from '@testing-library/react';
import Hud from './Hud';

it('shows the speed, altitude, track and climb, and the bank around the aircraft when it is centred', () => {
  const { rerender } = render(<Hud speedKt={98.4} altFt={2480} vsFpm={-512} trackDeg={5} bankDeg={15.2} turnDps={3} pathDeg={-3} centred/>);
  expect(screen.getByText('98')).toBeInTheDocument();
  expect(screen.getByText('2,480')).toBeInTheDocument();
  expect(screen.getByText('TRK 005°')).toBeInTheDocument();
  expect(screen.getByText('−510 fpm')).toBeInTheDocument();
  expect(screen.getByText('15° R')).toBeInTheDocument();
  // The pointer swings towards the low wing: clockwise (to the right of the scale) in a right bank.
  expect(screen.getByTestId('hud-bank-pointer')).toHaveAttribute('transform', 'rotate(15.2)');
  // Not following the aircraft: no horizon (it wouldn't be round the aircraft).
  rerender(<Hud speedKt={98} altFt={2480} vsFpm={0} trackDeg={5} bankDeg={15} turnDps={3} pathDeg={0} centred={false}/>);
  expect(screen.queryByText('15° R')).not.toBeInTheDocument();
});

describe('the 6-second trends', () => {
  const hud = (turnDps: number, vsFpm: number | null) => (
    <Hud speedKt={100} altFt={2500} vsFpm={vsFpm} trackDeg={90} bankDeg={0} turnDps={turnDps} pathDeg={0} centred/>
  );
  const num = (id: string, attr: string) => Number(screen.getByTestId(id).getAttribute(attr));

  it('the turn reaches the standard-rate mark at 3°/s, to the side it turns, with an arrow past the end', () => {
    const { rerender } = render(hud(3, 0));
    expect(num('hud-turn-trend', 'x')).toBe(0);
    expect(num('hud-turn-trend', 'width')).toBeCloseTo(45); // 18° × 2.5 px
    expect(screen.queryByTestId('hud-turn-past')).toBeNull();
    rerender(hud(-1.5, 0));
    expect(num('hud-turn-trend', 'x')).toBeCloseTo(-22.5);
    rerender(hud(6, 0));
    expect(num('hud-turn-trend', 'width')).toBe(60);
    expect(screen.getByTestId('hud-turn-past')).toBeInTheDocument();
  });

  it('the altitude goes up in a climb and down in a descent, on the tape\'s scale', () => {
    const { rerender } = render(hud(0, 500));
    // 50 ft in 6 s, 0.4 px per foot, up from the middle.
    expect(num('hud-alt-trend', 'y')).toBeCloseTo(-20);
    expect(num('hud-alt-trend', 'height')).toBeCloseTo(20);
    rerender(hud(0, -500));
    expect(num('hud-alt-trend', 'y')).toBe(0);
    expect(num('hud-alt-trend', 'height')).toBeCloseTo(20);
  });

  it('shows none when level and straight (GPS noise), or with no climb rate', () => {
    const { rerender } = render(hud(0.2, 40));
    expect(screen.queryByTestId('hud-turn-trend')).toBeNull();
    expect(screen.queryByTestId('hud-alt-trend')).toBeNull();
    rerender(hud(0, null));
    expect(screen.queryByTestId('hud-alt-trend')).toBeNull();
  });
});
