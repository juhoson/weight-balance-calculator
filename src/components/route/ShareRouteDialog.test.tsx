import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareRouteButton from './ShareRouteDialog';
import { createGroupFlight } from '../../api/backend';
import { setActiveGroup } from '../../lib/groupFlight';

jest.mock('qrcode', () => ({ toDataURL: jest.fn(async () => 'data:image/png;base64,QR') }));
jest.mock('../../api/backend', () => ({ createGroupFlight: jest.fn(), leaveGroupFlight: jest.fn() }));
const createGroup = createGroupFlight as jest.MockedFunction<typeof createGroupFlight>;

beforeEach(() => { setActiveGroup(null); localStorage.removeItem('groupFlight.callSign'); });

it('shares the route as a link and a QR code; the name goes into the link', async () => {
  const writeText = jest.fn(async () => undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  render(<ShareRouteButton route={{ from: 'ESOW', via: [], to: 'ESMQ', auto: false }} altitudes={{ cruiseAltitudeFt: 4500, altitudeChanges: [] }}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  expect(screen.getByTestId('share-route-chain')).toHaveTextContent('ESOW → ESMQ · 4,500 ft');
  expect(await screen.findByTestId('share-route-qr')).toHaveAttribute('src', 'data:image/png;base64,QR');
  fireEvent.change(screen.getByLabelText('Name (optional), shown to whoever opens it'), { target: { value: 'Kalmar' } });
  expect(screen.getByLabelText('Route link')).toHaveValue('http://localhost/?r=ESOW-ESMQ&ft=4500&n=Kalmar');
  // No share sheet in this browser: copy only.
  expect(screen.queryByRole('button', { name: /Share…/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('http://localhost/?r=ESOW-ESMQ&ft=4500&n=Kalmar'));
  expect(await screen.findByText('Copied')).toBeInTheDocument();
});

it('nothing to share without a departure and an arrival', () => {
  render(<ShareRouteButton route={{ from: 'ESOW', via: [], to: '', auto: false }}/>);
  expect(screen.getByRole('button', { name: 'Share' })).toBeDisabled();
});

it('starts a group flight: the link and QR code join it too', async () => {
  createGroup.mockResolvedValue({ code: 'ABCDEFGH23', name: null, createdBy: 'Me', expiresAt: '2099-01-01T14:00:00Z', memberCount: 1, member: true, members: [] });
  render(<ShareRouteButton route={{ from: 'ESOW', via: [], to: 'ESMQ', auto: false }} signedIn registration="SE-ABC"/>);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  expect(screen.getByLabelText('Your call sign, as the others see you')).toHaveValue('SE-ABC');
  fireEvent.click(screen.getByRole('button', { name: 'Start a group flight' }));
  await waitFor(() => expect(createGroup).toHaveBeenCalledWith(null, 'SE-ABC'));
  await waitFor(() => expect(screen.getByLabelText('Route link')).toHaveValue('http://localhost/?r=ESOW-ESMQ&g=ABCDEFGH23'));
  expect(screen.getByTestId('group-active')).toHaveTextContent('as SE-ABC');
});

it('signed out: no group flight without an account', () => {
  render(<ShareRouteButton route={{ from: 'ESOW', via: [], to: 'ESMQ', auto: false }}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  expect(screen.getByTestId('fly-together')).toHaveTextContent('Sign in to start a group flight.');
});
