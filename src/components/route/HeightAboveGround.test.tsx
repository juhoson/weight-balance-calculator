import React from 'react';
import { render, screen } from '@testing-library/react';
import { heightsAlong } from '../../lib/heightAboveGround';
import type { RouteObstacle } from '../../lib/obstacles';
import HeightPanel, { LowRouteWarning, type RouteClearance } from './HeightAboveGround';

// The fine print is behind "About": opened, as a pilot who reads it would.
beforeEach(() => { localStorage.setItem('about.route.height', 'open'); });

const at = (cruiseFt: number, more: Partial<RouteClearance> = {}): RouteClearance => ({
  heights: heightsAlong(Array.from({ length: 41 }, (_, nm) => ({ nm, ft: nm === 20 ? 2700 : 500 })),
    [{ nm: 0, ft: cruiseFt }, { nm: 40, ft: cruiseFt }], 40),
  totalNm: 40, terrain: 'ok', obstacles: [], obstaclesFailed: false, ...more,
});
const mast = { lat: 60, lon: 15, topFt: 2800, heightFt: 900, type: 'WINDMILL', name: 'T4', lit: true, offNm: 0.4, alongNm: 12, plannedFt: 3000, clearanceFt: 200 };

test('warns of low ground and close obstacles by the map; gone at a higher altitude', () => {
  const { rerender } = render(<LowRouteWarning clearance={at(3000, { obstacles: [mast as RouteObstacle] })}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('about 300 ft above ground at 20 NM');
  expect(screen.getByRole('alert')).toHaveTextContent('1 obstacle within 1 NM without 500 ft clearance. Least: wind turbine T4, 2,800 ft MSL, at 12 NM');
  rerender(<LowRouteWarning clearance={at(5500)}/>);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a path into the ground says so, and missing data is never all clear', () => {
  const { rerender } = render(<LowRouteWarning clearance={at(2500)}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('the ground is 200 ft above the path');
  rerender(<LowRouteWarning clearance={at(5500, { heights: [], terrain: 'loading' })}/>);
  expect(screen.getByRole('status')).toHaveTextContent('Checking the height above ground');
  rerender(<LowRouteWarning clearance={at(5500, { heights: [], terrain: 'failed', obstaclesFailed: true })}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('ground heights could not be loaded');
  expect(screen.getByRole('alert')).toHaveTextContent('obstacles could not be loaded');
  rerender(<LowRouteWarning clearance={at(5500, { obstaclesLoading: true })}/>);
  expect(screen.getByRole('status')).toHaveTextContent('Checking the obstacles');
});

test('obstacles of unknown height are warned of apart from the others', () => {
  render(<LowRouteWarning clearance={at(5500, { obstacles: [{ ...mast, basis: 'ASSUMED' }] as RouteObstacle[] })}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('1 obstacle of unknown height within 1 NM');
  expect(screen.getByRole('alert')).not.toHaveTextContent('Least:');
});

test('the panel: the lowest en route, where it is low and each leg\'s lowest', () => {
  render(<HeightPanel clearance={at(3000)} legs={[{ from: 'ESOW', to: 'WP1', distanceNm: 15 }, { from: 'WP1', to: 'ESVS', distanceNm: 25 }]}/>);
  expect(screen.getByText(/Lowest en route/)).toHaveTextContent('about 300 ft above ground at 20 NM (path 3,000 ft, ground 2,700 ft)');
  expect(screen.getByText(/^ESOW → WP1/)).toHaveTextContent('lowest about 2,500 ft');
  expect(screen.getByText(/^WP1 → ESVS/)).toHaveTextContent('lowest about 300 ft');
  expect(screen.getByText(/about every 1\.0 NM/)).toBeInTheDocument();
});
