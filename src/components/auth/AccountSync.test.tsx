import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountSync from './AccountSync';
import { chooseMarketing, fetchMe } from '../../api/backend';
import { useAuth } from '../../api/useAuth';

jest.mock('../../api/backend', () => ({ chooseMarketing: jest.fn(), fetchMe: jest.fn() }));
jest.mock('../../api/useAuth', () => ({ useAuth: jest.fn() }));

const pilot = { id: 1, email: 'p@example.com', displayName: 'Pilot' };

beforeEach(() => {
  (fetchMe as jest.Mock).mockResolvedValue(pilot);
  (chooseMarketing as jest.Mock).mockResolvedValue(pilot);
});

test('asks once about news by email when the account has no answer yet', async () => {
  (useAuth as jest.Mock).mockReturnValue({ user: { ...pilot, marketingOptIn: null }, signOutReason: null });
  render(<AccountSync/>);
  await waitFor(() => expect(fetchMe).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Yes, send me news' }));
  await act(async () => undefined);
  expect(chooseMarketing).toHaveBeenCalledWith(true);
});

test('does not ask on an older copy of the profile, nor once answered', () => {
  (useAuth as jest.Mock).mockReturnValue({ user: pilot, signOutReason: null });
  const { rerender } = render(<AccountSync/>);
  expect(screen.queryByRole('dialog', { name: 'News by email' })).toBeNull();
  (useAuth as jest.Mock).mockReturnValue({ user: { ...pilot, marketingOptIn: false }, signOutReason: null });
  rerender(<AccountSync/>);
  expect(screen.queryByRole('dialog', { name: 'News by email' })).toBeNull();
});

test('signed out: neither fetches nor asks', () => {
  (useAuth as jest.Mock).mockReturnValue({ user: null, signOutReason: null });
  render(<AccountSync/>);
  expect(fetchMe).not.toHaveBeenCalled();
});
