import { fireEvent, render, screen } from '@testing-library/react';
import NotamPanel from './NotamPanel';
import { essx, routeWeather } from '../../lib/testRoute';
import type { AirportInfo, Notam, NotamBulletin } from '../../types/route';

const kjfk: AirportInfo = { ...essx, code: 'KJFK', name: 'John F Kennedy Intl', lat: 40.6398, lon: -73.7789, country: 'US' };
const kewr: AirportInfo = { ...essx, code: 'KEWR', name: 'Newark Liberty Intl', lat: 40.6925, lon: -74.1687, country: 'US' };
const from = Date.parse('2026-12-14T15:00:00Z'), to = Date.parse('2026-12-14T17:00:00Z');
const n = (over: Partial<Notam>): Notam => ({
  id: 'A0001/26', section: 'AERODROME', location: null, locationName: null, text: 'x', from: '2026-12-14T00:00:00Z', to: null,
  toEstimated: false, area: null, position: null, ...over,
});
const swedish: NotamBulletin = { issuedAt: '2026-12-14T11:00:00Z', source: 'LFV', notams: [n({ id: 'B9999/26', section: 'EN_ROUTE', text: 'SWEDISH FIR' })] };
const abroad: NotamBulletin = {
  issuedAt: '2026-12-14T14:00:00Z', source: 'FAA NOTAM Management Service', notams: [
    n({ id: 'A1234/26', location: 'KJFK', text: 'RWY 04L/22R CLSD' }),
    n({ id: 'A0042/26', section: 'EN_ROUTE', text: 'ZNY FIR GPS INTERFERENCE', position: { lat: 40.7, lon: -74, radiusNm: 999 } }),
  ],
};

beforeEach(() => localStorage.clear());

it('JFK to Newark: the airport\'s and the route\'s NOTAMs from the FAA, none of Sweden\'s', () => {
  render(<NotamPanel bulletin={swedish} abroad={abroad} trip={routeWeather(kjfk, kewr, 11)} from={from} to={to}/>);
  expect(screen.getByRole('button', { name: /For the flight \(2\)/ })).toHaveTextContent('KJFK 1 · en route 1');
  fireEvent.click(screen.getByRole('button', { name: /For the flight/ }));
  expect(screen.getByText('RWY 04L/22R CLSD')).toBeInTheDocument();
  expect(screen.getByText('ZNY FIR GPS INTERFERENCE')).toBeInTheDocument();
  expect(screen.queryByText('SWEDISH FIR')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'About' }));
  expect(screen.getByText(/not as official FAA information/)).toBeInTheDocument();
  expect(screen.queryByText(/autorouter/)).toBeNull();
  expect(screen.queryByText(/LFV/)).toBeNull();
});

it('with no source abroad, a route outside Sweden shows no NOTAMs panel at all', () => {
  const { container } = render(<NotamPanel bulletin={swedish} trip={routeWeather(kjfk, kewr, 11)} from={from} to={to}/>);
  expect(container).toBeEmptyDOMElement();
});

it('with both sources, autorouter is named for the European airports', () => {
  render(<NotamPanel bulletin={null} abroad={{ ...abroad, source: 'FAA NOTAM Management Service + autorouter.aero (Eurocontrol EAD)' }}
    trip={routeWeather(kjfk, kewr, 11)} from={from} to={to}/>);
  fireEvent.click(screen.getByRole('button', { name: 'About' }));
  expect(screen.getByText(/not as official FAA information/)).toBeInTheDocument();
  expect(screen.getByText(/European airports also/)).toBeInTheDocument();
});
