import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareRouteButton from './ShareRouteDialog';

jest.mock('qrcode', () => ({ toDataURL: jest.fn(async () => 'data:image/png;base64,QR') }));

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
