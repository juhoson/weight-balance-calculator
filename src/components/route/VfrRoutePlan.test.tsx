import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fetchAerodrome, fetchAirspacesAlong } from '../../api/backend';
import type { PlannedRoute } from '../../lib/route';
import { resetAerodromes } from '../../lib/useRouteWeather';
import type { RouteWeather } from '../../types/route';
import { useVfrPlanner, VfrRouteBanner } from './VfrRoutePlan';

jest.mock('../../api/backend', () => ({
  ...jest.requireActual('../../api/backend'), fetchAerodrome: jest.fn(), fetchAirspacesAlong: jest.fn(),
}));

const places: Record<string, { lat: number; lon: number }> = { AAAA: { lat: 59, lon: 16 }, BBBB: { lat: 59, lon: 18 }, CCCC: { lat: 60, lon: 17 } };
const restricted = {
  id: 'r1', name: 'ES-R1', type: 'R', icaoClass: null, activation: null, frequencies: [],
  polygon: [[16.9, 58.9], [17.1, 58.9], [17.1, 59.1], [16.9, 59.1]],
  lower: { ft: 0, datum: 'GND', label: 'GND' }, upper: { ft: 5000, datum: 'MSL', label: '5,000 ft MSL' },
};
let current: PlannedRoute;

const Planner: React.FC<{ start: PlannedRoute }> = ({ start }) => {
  const [route, setRoute] = React.useState(start);
  current = route;
  const airport = (code: string) => ({ code, name: code, elevationFt: 0, ...places[code] });
  const data = React.useMemo(() => ({
    departure: airport(route.from), arrival: airport(route.to), waypoints: route.via.map(code => ({ code })),
  }) as unknown as RouteWeather, [route]);
  const planner = useVfrPlanner(route, setRoute, data, 3000, 18);
  return (
    <>
      <button onClick={() => planner.flyTo('BBBB')}>to B</button>
      <button onClick={() => setRoute({ ...route, to: 'CCCC' })}>to C by hand</button>
      <VfrRouteBanner planner={planner}/>
    </>
  );
};
const local: PlannedRoute = { from: 'AAAA', to: 'AAAA', via: [], auto: true };

beforeEach(() => {
  resetAerodromes();
  (fetchAerodrome as jest.Mock).mockReset().mockResolvedValue({ code: '', circuits: [], reportingPoints: [] });
  (fetchAirspacesAlong as jest.Mock).mockReset().mockResolvedValue([restricted]);
});

test('from a local flight: a destination gets a route around the airspace; flown direct if wanted', async () => {
  render(<Planner start={local}/>);
  fireEvent.click(screen.getByText('to B'));
  expect(screen.getByText(/Planning a VFR route/)).toBeInTheDocument();
  expect(await screen.findByText('Goes around: ES-R1.')).toBeInTheDocument();
  expect(current).toMatchObject({ from: 'AAAA', to: 'BBBB', auto: false });
  expect(current.via.length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Fly direct' }));
  expect(current).toMatchObject({ from: 'AAAA', to: 'BBBB', via: [] });
  await waitFor(() => expect(screen.queryByTestId('vfr-route')).toBeNull());
});

test('undo puts the route and its waypoints back', async () => {
  render(<Planner start={{ from: 'AAAA', to: 'CCCC', via: ['5930N01620E'], auto: false }}/>);
  fireEvent.click(screen.getByText('to B'));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(current).toEqual({ from: 'AAAA', to: 'CCCC', via: ['5930N01620E'], auto: false });
});

test('without the airspace it says nothing is avoided', async () => {
  (fetchAirspacesAlong as jest.Mock).mockRejectedValue(new Error('down'));
  render(<Planner start={local}/>);
  fireEvent.click(screen.getByText('to B'));
  expect(await screen.findByRole('alert')).toHaveTextContent('does not avoid any');
  expect(current.via).toEqual([]);
});

test('a route changed by hand while planning is left alone', async () => {
  let give: (list: unknown[]) => void = () => undefined;
  (fetchAirspacesAlong as jest.Mock).mockReturnValue(new Promise(resolve => { give = resolve; }));
  render(<Planner start={local}/>);
  fireEvent.click(screen.getByText('to B'));
  await waitFor(() => expect(fetchAirspacesAlong).toHaveBeenCalled());
  fireEvent.click(screen.getByText('to C by hand'));
  give([restricted]);
  await waitFor(() => expect(screen.queryByText(/Planning/)).toBeNull());
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(current).toMatchObject({ to: 'CCCC', via: [] });
  expect(screen.queryByTestId('vfr-route')).toBeNull();
});
