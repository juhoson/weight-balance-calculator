import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import MyFlightsButton from './MyFlights';
import { deleteEmergencyTrack, downloadEmergencyTrack, listEmergencyTracks, listTracks } from '../../api/backend';

jest.mock('../../api/backend', () => ({
  listTracks: jest.fn(),
  deleteTrack: jest.fn(),
  downloadTrackKml: jest.fn(),
  listEmergencyTracks: jest.fn(),
  deleteEmergencyTrack: jest.fn(),
  downloadEmergencyTrack: jest.fn(),
}));

const track = (id: number, held: boolean) => ({
  id, registration: 'SE-ABC', startedAt: '2026-12-04T10:15:00Z', lastPointAt: '2026-12-04T10:25:00Z', endedAt: null,
  pointCount: 600, deleteAfter: '2027-03-04T10:25:00Z', held,
});

test('the emergency tracks: listed apart, downloadable, deletable unless an authority asked us to keep one', async () => {
  (listTracks as jest.Mock).mockResolvedValue([]);
  (listEmergencyTracks as jest.Mock).mockResolvedValue([track(1, false), track(2, true)]);
  (deleteEmergencyTrack as jest.Mock).mockResolvedValue(undefined);
  (downloadEmergencyTrack as jest.Mock).mockResolvedValue(undefined);
  render(<MyFlightsButton/>);
  fireEvent.click(screen.getByRole('button', { name: /My flights/ }));
  const list = await screen.findByTestId('emergency-tracks');
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getByText(/kept at an authority's request/)).toBeInTheDocument();
  // Only the one not held can be deleted.
  expect(within(list).getAllByRole('button', { name: /^Delete the emergency track/ })).toHaveLength(1);

  fireEvent.click(within(list).getByRole('button', { name: /^Delete the emergency track/ }));
  fireEvent.click(within(list).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(within(screen.getByTestId('emergency-tracks')).getAllByRole('listitem')).toHaveLength(1));
  expect(deleteEmergencyTrack).toHaveBeenCalledWith(1);
  // The held one can still be downloaded.
  fireEvent.click(within(screen.getByTestId('emergency-tracks')).getByRole('button', { name: /as CSV$/ }));
  expect(downloadEmergencyTrack).toHaveBeenCalledWith(2, 'csv');
});

test('no emergency tracks: no section', async () => {
  (listTracks as jest.Mock).mockResolvedValue([]);
  (listEmergencyTracks as jest.Mock).mockResolvedValue([]);
  render(<MyFlightsButton/>);
  fireEvent.click(screen.getByRole('button', { name: /My flights/ }));
  expect(await screen.findByText(/No flights yet/)).toBeInTheDocument();
  expect(screen.queryByTestId('emergency-tracks')).toBeNull();
});
