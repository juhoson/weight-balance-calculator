import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import GroupFlightBanner, { utcTime } from './GroupFlightBanner';
import { fetchGroupFlight, joinGroupFlight, leaveGroupFlight } from '../../api/backend';
import { activeGroup, setActiveGroup } from '../../lib/groupFlight';

jest.mock('../../api/backend', () => ({ fetchGroupFlight: jest.fn(), joinGroupFlight: jest.fn(), leaveGroupFlight: jest.fn() }));
const fetchGroup = fetchGroupFlight as jest.MockedFunction<typeof fetchGroupFlight>;
const join = joinGroupFlight as jest.MockedFunction<typeof joinGroupFlight>;
const leave = leaveGroupFlight as jest.MockedFunction<typeof leaveGroupFlight>;
const expiresAt = '2099-01-01T14:00:00Z';
const group = { code: 'ABCDEFGH23', name: 'Kalmar trip', createdBy: 'Lead Pilot', expiresAt, memberCount: 2, member: false, members: [] };

beforeEach(() => {
  fetchGroup.mockReset(); join.mockReset(); leave.mockReset();
  setActiveGroup(null);
  localStorage.removeItem('groupFlight.callSign');
  window.history.replaceState(null, '', '/plan/?r=ESOW-ESMQ&g=abcdefgh23');
});

it('joins from the link with a call sign, then shows the group with a way out', async () => {
  fetchGroup.mockResolvedValue(group);
  join.mockResolvedValue({ ...group, member: true, memberCount: 3 });
  leave.mockResolvedValue(undefined);
  render(<GroupFlightBanner signedIn registration="SE-XYZ"/>);
  expect(await screen.findByText('Fly together: Kalmar trip')).toBeInTheDocument();
  expect(screen.getByText('Started by Lead Pilot · 2 pilots · until 2099-01-01 14:00Z')).toBeInTheDocument();
  expect(fetchGroup).toHaveBeenCalledWith('ABCDEFGH23');
  const callSign = screen.getByLabelText('Your call sign, as the others see you');
  expect(callSign).toHaveValue('SE-XYZ');
  fireEvent.click(screen.getByRole('button', { name: 'Join' }));
  await waitFor(() => expect(join).toHaveBeenCalledWith('ABCDEFGH23', 'SE-XYZ'));
  expect(await screen.findByTestId('group-active')).toHaveTextContent('Flying together: Kalmar trip · as SE-XYZ · until 2099-01-01 14:00Z');
  expect(screen.queryByTestId('group-join')).not.toBeInTheDocument();
  expect(window.location.search).toBe('?r=ESOW-ESMQ'); // the route's banner keeps its part
  fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(leave).toHaveBeenCalledWith('ABCDEFGH23'));
  await waitFor(() => expect(activeGroup()).toBeNull());
});

it('signed out: sign in to join, and nothing is asked of the server', () => {
  render(<GroupFlightBanner signedIn={false}/>);
  expect(screen.getByText('Sign in to join the group flight.')).toBeInTheDocument();
  expect(fetchGroup).not.toHaveBeenCalled();
});

it('an ended group says so', async () => {
  fetchGroup.mockRejectedValue(new Error('This group flight has ended or the link is wrong.'));
  render(<GroupFlightBanner signedIn/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('has ended');
});

it('the end of the group: today, tomorrow or a date', () => {
  const now = Date.UTC(2026, 11, 11, 6, 0);
  expect(utcTime('2026-12-11T18:30:00Z', now)).toBe('18:30Z');
  expect(utcTime('2026-12-12T06:00:00Z', now)).toBe('tomorrow 06:00Z');
  expect(utcTime('2026-12-14T06:00:00Z', now)).toBe('2026-12-14 06:00Z');
});
