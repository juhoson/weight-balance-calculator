import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import Attitude, { attitudeScale, LiveAttitude, type HorizonPicture, type LiveFix } from './Attitude';
import { endAlong, runwayPicture, windOnRunway } from '../../lib/horizonRunway';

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

it('draws the runway ahead on the horizon, tilting with it, with its label and, close enough, its numbers', () => {
  const start = { lat: 59.6, lon: 16.6 };
  const rwy = { ident: '36', start, end: endAlong(start, 0, 2000 / 0.3048), widthM: 45, elevationFt: 100 };
  const far = runwayPicture(rwy, { lat: 59.6 - 2 / 60, lon: 16.6, altFt: 100 + 637, trackDeg: 0 });
  const { rerender } = render(<Attitude speedKt={70} altFt={737} vsFpm={-370} trackDeg={0} bankDeg={10} turnDps={0} pathDeg={-3} scale={1.5} runway={far}/>);
  const drawn = screen.getByTestId('horizon-runway');
  expect(drawn.style.transform).toBe(screen.getByTestId('attitude-horizon').style.transform);
  expect(screen.getByTestId('horizon-runway-label')).toHaveTextContent('RWY 36 · 2.0 NM');
  expect(drawn.querySelectorAll('text')).toHaveLength(1); // too far to read the numbers
  const near = runwayPicture(rwy, { lat: 59.6 - 0.1 / 60, lon: 16.6, altFt: 100 + 32, trackDeg: 0 });
  rerender(<Attitude speedKt={70} altFt={132} vsFpm={-370} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={-3} scale={1.5} runway={near}/>);
  expect(screen.getByTestId('horizon-runway').querySelectorAll('text')[0]).toHaveTextContent('36');
  rerender(<Attitude speedKt={70} altFt={132} vsFpm={-370} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={-3} scale={1.5}/>);
  expect(screen.queryByTestId('horizon-runway')).toBeNull();
});

it('the flight director: bars banked and moved to what to fly, the route ahead, and what it aims for', () => {
  const fd = { bankDeg: -12, pathDeg: 3, xtkNm: 0.4, targetFt: 2500, line: [[[-2, -1], [-1, -0.5], [0, 0]]] as Array<Array<[number, number]>> };
  render(<Attitude speedKt={90} altFt={2000} vsFpm={0} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={0} scale={1} fd={fd}/>);
  // Against the aircraft symbol: bank 12° left, climb 3° (18 px up at 6 px per degree).
  expect(screen.getByTestId('fd-bars').style.transform).toBe('rotate(-12.0deg) translateY(-18.0px)');
  expect(screen.getByTestId('fd-route').querySelectorAll('polyline')).toHaveLength(2);
  expect(screen.getByTestId('fd-label')).toHaveTextContent('FD · 2,500 ft · 0.4 NM R');
});

it('the ground by what it is, obstacles, traffic and the next waypoint, with an arrow to it along the top', () => {
  render(
    <Attitude speedKt={100} altFt={2000} vsFpm={0} trackDeg={0} bankDeg={10} turnDps={0} pathDeg={0} scale={1}
      ground={[{ cover: 3, points: [[-10, -2], [10, -2], [10, -1], [-10, -1]], opacity: 0.8 }]}
      obstacles={[{ base: [5, -3], top: [5, -1], warn: true, label: '1900' }]}
      traffic={[{ at: [-8, 1], level: 'conflict', label: '+05', above: true }]}
      waypoint={{ name: 'ESOW', nm: 12.4, relDeg: 30, at: [30, -1] }}/>,
  );
  expect(screen.getByTestId('horizon-ground').style.transform).toContain('rotate(-10deg)');
  expect(screen.getByTestId('horizon-ground').querySelector('polygon')!.getAttribute('fill')).toBe('#8fae4b');
  expect(screen.getByTestId('horizon-obstacle').textContent).toBe('1900');
  expect(screen.getByTestId('horizon-traffic').textContent).toBe('+05');
  expect(screen.getByTestId('horizon-waypoint').textContent).toBe('ESOW');
  expect(screen.getByTestId('waypoint-pointer').textContent).toBe('ESOW · 12 NM');
  expect(screen.getByTestId('waypoint-pointer').querySelector('svg')!.style.transform).toBe('rotate(30deg)');
});

test('live: between fixes the horizon is drawn from where the aircraft has got to by then', async () => {
  const seen: LiveFix[] = [];
  const picture = (f: LiveFix): HorizonPicture => {
    seen.push(f);
    return { runway: null, fd: null, ground: [], obstacles: [], traffic: [], waypoint: null };
  };
  const fix = { lat: 59.5, lon: 16.6, altFt: 2000, trackDeg: 90, speedKt: 120, vsFpm: 0 };
  render(<LiveAttitude fix={fix} turnDps={0} scale={1} picture={picture}/>);
  // At once from the fix itself, then moved on east, frame by frame.
  expect(seen[0]).toMatchObject({ lat: 59.5, lon: 16.6 });
  await waitFor(() => expect(seen[seen.length - 1].lon).toBeGreaterThan(16.6));
  expect(screen.getByTestId('attitude')).toBeInTheDocument();
});

it('roads, railways and rivers on the ground: a path for each kind and width, a near road wider than a far one', () => {
  render(
    <Attitude speedKt={100} altFt={2000} vsFpm={0} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={0} scale={1}
      lines={[
        { kind: 'road', points: [[-20, -10], [20, -10]], nm: 0.3 },
        { kind: 'road', points: [[-20, -2], [20, -2]], nm: 8 },
        { kind: 'road', points: [[-20, -2.1], [20, -2.1]], nm: 8 },
        { kind: 'river', points: [[-5, -4], [5, -3]], nm: 3 },
      ]}/>,
  );
  const paths = Array.from(screen.getByTestId('horizon-lines').querySelectorAll('path'));
  // The river first (under the roads); the two far roads one path.
  expect(paths).toHaveLength(3);
  expect(paths[0].getAttribute('stroke')).toBe('#4a8fd6');
  const widths = paths.slice(1).map(p => Number(p.getAttribute('stroke-width')));
  expect(widths[1]).toBeGreaterThan(widths[0]);
  expect(paths[1].getAttribute('d')!.match(/M/g)).toHaveLength(2);
});

it('darker at night, a little with dark colours, as it was by day; the warnings above the veil keep their colours', () => {
  const props = { speedKt: 100, altFt: 2000, vsFpm: 0, trackDeg: 0, bankDeg: 0, turnDps: 0, pathDeg: 0, scale: 1,
    obstacles: [{ base: [5, -3] as [number, number], top: [5, -1] as [number, number], warn: true, label: '1900' }] };
  const { rerender } = render(<Attitude {...props}/>);
  expect(screen.queryByTestId('horizon-dim')).toBeNull();
  rerender(<Attitude {...props} dim="dark"/>);
  const veil = (el: HTMLElement) => Number(/,\s*([\d.]+)\)$/.exec(el.style.background)?.[1]);
  const dark = veil(screen.getByTestId('horizon-dim'));
  rerender(<Attitude {...props} dim="night"/>);
  expect(veil(screen.getByTestId('horizon-dim'))).toBeGreaterThan(dark);
  // The obstacle is drawn after (above) the veil.
  const all = Array.from(screen.getByTestId('attitude').children);
  expect(all.indexOf(screen.getByTestId('horizon-scene'))).toBeGreaterThan(all.indexOf(screen.getByTestId('horizon-dim')));
});

it('in a crosswind the view looks along the nose, and the flight path marker shows the track off to the side', () => {
  // ESSX RWY 05 final: crabbed 10° left into a wind from the left (scale 1: 6 px a degree).
  const { rerender } = render(<Attitude speedKt={66} altFt={300} vsFpm={-500} trackDeg={50} bankDeg={0} turnDps={0} pathDeg={-4} scale={1}
    driftDeg={10} windFrom="ESSX METAR"/>);
  expect(screen.getByTestId('flight-path-marker').style.transform).toBe('rotate(0deg) translateX(60.0px) rotate(0deg)');
  expect(screen.getByTestId('drift-label')).toHaveTextContent('Nose 10° left of track · wind ESSX METAR');
  // Next to no drift: no marker (it would sit on the aircraft symbol).
  rerender(<Attitude speedKt={66} altFt={300} vsFpm={-500} trackDeg={50} bankDeg={0} turnDps={0} pathDeg={-4} scale={1} driftDeg={1}/>);
  expect(screen.queryByTestId('flight-path-marker')).toBeNull();
});

it('with snow on the ground, the winter colours', () => {
  const field = { points: [[-10, -1], [10, -1], [10, -5], [-10, -5]] as Array<[number, number]>, cover: 3, opacity: 1 };
  const { container, rerender } = render(<Attitude speedKt={90} altFt={1500} vsFpm={0} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={0} scale={1}
    ground={[field as never]}/>);
  const fill = () => container.querySelector('[data-testid="horizon-ground"] polygon')?.getAttribute('fill');
  const summer = fill();
  rerender(<Attitude speedKt={90} altFt={1500} vsFpm={0} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={0} scale={1} ground={[field as never]} winter/>);
  expect(fill()).not.toBe(summer);
});

it('the runway far out is bracketed so it is found at once; close in, not', () => {
  const start = { lat: 59.6, lon: 16.6 };
  const rwy = { ident: '01', start, end: endAlong(start, 0, 900 / 0.3048), widthM: 30, elevationFt: 20 };
  // ESOW 01 from the iPad recording: 1 NM out, 350 ft up.
  const far = runwayPicture(rwy, { lat: 59.6 - 1 / 60, lon: 16.6, altFt: 20 + 350, trackDeg: 0 });
  const near = runwayPicture(rwy, { lat: 59.6 - 0.1 / 60, lon: 16.6, altFt: 20 + 40, trackDeg: 0 });
  const { rerender } = render(<Attitude speedKt={60} altFt={370} vsFpm={-330} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={-3} scale={1.5} runway={far}/>);
  expect(screen.getByTestId('horizon-runway-brackets')).toBeInTheDocument();
  rerender(<Attitude speedKt={60} altFt={60} vsFpm={-330} trackDeg={0} bankDeg={0} turnDps={0} pathDeg={-3} scale={1.5} runway={near}/>);
  expect(screen.queryByTestId('horizon-runway-brackets')).toBeNull();
});

it('the wind on the runway: faint arrows across it and the METAR wind beside them', () => {
  const start = { lat: 59.578, lon: 16.63 };
  const rwy = { ident: '05', start, end: endAlong(start, 50, 2900), widthM: 23, elevationFt: 150 };
  const eye = { ...endAlong(start, 230, 3038), altFt: 450, trackDeg: 50 };
  render(<Attitude speedKt={66} altFt={450} vsFpm={-450} trackDeg={50} bankDeg={0} turnDps={0} pathDeg={-4} scale={1.5}
    runway={runwayPicture(rwy, eye)} runwayWind={windOnRunway(rwy, eye, { fromTrue: 330, kt: 12 })}/>);
  const wind = screen.getByTestId('horizon-runway-wind');
  expect(wind.querySelectorAll('path').length).toBe(4); // two arrows, each with its halo
  expect(wind).toHaveTextContent('330°/12');
});

it("the runway's label beside it, towards the middle, when it is off to the right (not under the altitude tape)", () => {
  const start = { lat: 59.6, lon: 16.6 };
  const rwy = { ident: '05', start, end: endAlong(start, 0, 900 / 0.3048), widthM: 23, elevationFt: 20 };
  // Looking 15° left of the runway: it's off to the right.
  const pic = runwayPicture(rwy, { lat: 59.6 - 0.5 / 60, lon: 16.6, altFt: 20 + 200, trackDeg: -15 });
  render(<Attitude speedKt={65} altFt={220} vsFpm={-400} trackDeg={345} bankDeg={0} turnDps={0} pathDeg={-3} scale={1.5} runway={pic}/>);
  const label = screen.getByTestId('horizon-runway-label');
  expect(label.getAttribute('text-anchor')).toBe('end');
});
