import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import OfflineMapStatus from './OfflineMapStatus';
import { fetchMapStatus } from '../../api/backend';

jest.mock('../../api/backend', () => ({
  ...jest.requireActual('../../api/backend'),
  fetchMapStatus: jest.fn(),
}));

const route = [{ lat: 59.59, lon: 16.63 }, { lat: 59.35, lon: 17.94 }];
let kept: Map<string, unknown>;

beforeEach(() => {
  (fetchMapStatus as jest.Mock).mockResolvedValue({
    airspace: true, minZoom: 4, maxZoom: 14, basemap: { minZoom: 0, maxZoom: 9, bounds: [4, 53.5, 32, 71.5] },
  });
  kept = new Map();
  (window as unknown as { caches: unknown }).caches = {
    has: async () => kept.size > 0,
    open: async () => ({
      match: async (url: string) => kept.get(url),
      put: async (url: string, res: unknown) => { kept.set(url, res); },
      keys: async () => Array.from(kept.keys()).map(url => ({ url })),
    }),
    delete: async () => true,
  };
  global.fetch = jest.fn(async () => ({ status: 200 })) as unknown as typeof fetch;
});

afterEach(() => {
  delete (window as unknown as { caches?: unknown }).caches;
});

test('says the route\'s map is not on the device, and saves it on a tap', async () => {
  render(<OfflineMapStatus points={route}/>);
  expect(await screen.findByText('Map not saved for offline')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
  expect(await screen.findByText('Map for this route saved for offline', {}, { timeout: 5000 })).toBeInTheDocument();
  const urls = Array.from(kept.keys());
  expect(urls.some(u => u.includes('/api/map/base/9/'))).toBe(true);
  expect(urls.some(u => u.includes('/api/map/airspace/10/'))).toBe(true);
});

test('a route already saved shows as saved, with nothing to do', async () => {
  const first = render(<OfflineMapStatus points={route}/>);
  fireEvent.click(await screen.findByRole('button', { name: 'Save now' }));
  await screen.findByText('Map for this route saved for offline', {}, { timeout: 5000 });
  first.unmount();
  render(<OfflineMapStatus points={route}/>);
  expect(await screen.findByText('Map for this route saved for offline')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save now' })).toBeNull();
});
