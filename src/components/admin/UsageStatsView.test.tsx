import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import UsageStatsView from './UsageStatsView';
import AdminTabs from './AdminTabs';
import { fetchUsageStats } from '../../api/backend';
import type { UsageStats } from '../../types/admin';

jest.mock('../../api/backend', () => ({
  fetchUsageStats: jest.fn(),
  listMembers: jest.fn(() => Promise.resolve([])),
}));
jest.mock('./ClubAircraftAdmin', () => () => null);
jest.mock('./AdminPage', () => () => <p>Members list</p>);

const day = (i: number) => new Date(Date.UTC(2026, 11, 7) - (89 - i) * 86_400_000).toISOString().slice(0, 10);
const stats: UsageStats = {
  today: '2026-12-07',
  periods: [
    { days: 1, events: { planner: { people: 12, uses: 15, signedIn: 3 }, navigation: { people: 2, uses: 2, signedIn: 2 } },
      platforms: { planner: { web: { people: 9, uses: 11, signedIn: 1 }, ios: { people: 3, uses: 4, signedIn: 2 } } } },
    { days: 7, events: { planner: { people: 60, uses: 80, signedIn: 9 } }, platforms: {} },
    { days: 30, events: { planner: { people: 200, uses: 260, signedIn: 20 }, calculation: { people: 150, uses: 170, signedIn: 18 } }, platforms: {} },
  ],
  days: Array.from({ length: 90 }, (_, i) => ({ day: day(i), events: i === 89 ? { planner: { people: 12, uses: 15, signedIn: 3 } } : {} })),
  months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, events: i === 11 ? { navigation: { people: 4, uses: 7, signedIn: 4 } } : {} })),
};

beforeEach(() => (fetchUsageStats as jest.Mock).mockResolvedValue(stats));

test('today, 7 and 30 days per event and platform, a bar a day and the months', async () => {
  render(<UsageStatsView/>);
  const today = await screen.findByTestId('usage-period-1');
  expect(within(today).getByText('Today')).toBeInTheDocument();
  expect(within(today).getByText('12')).toBeInTheDocument();
  expect(within(today).getByText('people · 15 uses')).toBeInTheDocument();
  expect(within(today).getByText('Web 9 · iOS 3 · 3 signed in')).toBeInTheDocument();
  expect(within(today).getByText('people · 2 flights')).toBeInTheDocument();
  expect(within(screen.getByTestId('usage-period-30')).getByText('150')).toBeInTheDocument();
  expect(screen.getAllByTestId('usage-day')).toHaveLength(30);
  fireEvent.click(screen.getByRole('tab', { name: '90 days' }));
  expect(screen.getAllByTestId('usage-day')).toHaveLength(90);
  expect(screen.getByText('7 Dec: 12 people, 15 uses')).toBeInTheDocument();
  const december = screen.getByText('December 2026').closest('tr') as HTMLElement;
  expect(within(december).getByText('4 / 7')).toBeInTheDocument();
});

test('the Statistics tab is only for site admins', async () => {
  const { rerender } = render(<AdminTabs access={{ siteAdmin: false, admin: true, clubs: [] }}/>);
  expect(screen.queryByRole('tab', { name: 'Statistics' })).not.toBeInTheDocument();
  rerender(<AdminTabs access={{ siteAdmin: true, admin: true, clubs: [] }}/>);
  fireEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
  expect(await screen.findByTestId('usage-period-7')).toBeInTheDocument();
});

test('QR codes and links by source, the most visited first', async () => {
  (fetchUsageStats as jest.Mock).mockResolvedValue({
    ...stats,
    sources: [
      { source: 'untagged', periods: { 30: { people: 2, uses: 2, signedIn: 0 } }, platforms: { ios: { people: 2, uses: 2, signedIn: 0 } } },
      { source: 'hff', periods: { 1: { people: 1, uses: 1, signedIn: 0 }, 7: { people: 4, uses: 5, signedIn: 0 }, 30: { people: 4, uses: 5, signedIn: 0 } },
        platforms: { ios: { people: 3, uses: 4, signedIn: 0 }, android: { people: 1, uses: 1, signedIn: 0 } } },
    ],
  });
  render(<UsageStatsView/>);
  const table = await screen.findByTestId('usage-sources');
  const rows = within(table).getAllByRole('row');
  expect(rows[1]).toHaveTextContent('hff');
  expect(within(rows[1]).getAllByText('4 / 5')).toHaveLength(2);
  expect(within(rows[1]).getByText('iOS 3 · Android 1')).toBeInTheDocument();
  expect(rows[2]).toHaveTextContent('untagged');
});

test('who is flying with the navigation now, for a quiet moment to deploy', async () => {
  (fetchUsageStats as jest.Mock).mockResolvedValue({ ...stats, navigatingNow: 2 });
  const { unmount } = render(<UsageStatsView/>);
  expect(await screen.findByTestId('navigating-now')).toHaveTextContent('2 flying with the navigation now');
  unmount();
  (fetchUsageStats as jest.Mock).mockResolvedValue({ ...stats, navigatingNow: 0 });
  render(<UsageStatsView/>);
  expect(await screen.findByTestId('navigating-now')).toHaveTextContent('a quiet moment to deploy');
});
