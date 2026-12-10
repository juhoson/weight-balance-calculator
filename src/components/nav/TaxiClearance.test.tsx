import { fireEvent, render, screen } from '@testing-library/react';
import TaxiClearance from './TaxiClearance';
import type { AirportLayout } from '../../lib/airportLayout';
import esow from '../../lib/__fixtures__/layout-ESOW.json';

const apron: [number, number] = [59.588304, 16.625953];

it('taps the taxiways in order and where to; shows the route found before it is used', () => {
  const onShow = jest.fn();
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="HP RWY 19" onShow={onShow} onClear={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'A' }));
  fireEvent.click(screen.getByRole('button', { name: 'B' }));
  fireEvent.click(screen.getByRole('button', { name: 'HP RWY 19' }));
  expect(screen.getByLabelText('Taxi clearance')).toHaveValue('A B HP RWY 19');
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('A → B → holding point RWY 19');
  fireEvent.click(screen.getByRole('button', { name: 'Show the route' }));
  expect(onShow).toHaveBeenCalledWith('A B HP RWY 19', expect.objectContaining({ endName: 'holding point RWY 19' }));
});

it('no destination typed: the suggested one; taxiways that don\'t join up can\'t be shown', () => {
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="APRON" onShow={jest.fn()} onClear={jest.fn()}/>);
  fireEvent.change(screen.getByLabelText('Taxi clearance'), { target: { value: 'C' } });
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('C → the apron');
  fireEvent.change(screen.getByLabelText('Taxi clearance'), { target: { value: 'F G Q' } });
  expect(screen.getByText(/don.t join up/)).toBeInTheDocument();
  expect(screen.getByText('Not on the map here: Q.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Show the route' })).toBeDisabled();
});

it('says when the runway the clearance goes to has the wind from behind', () => {
  const windCheck = jest.fn((rwy: string) => (rwy === '19' ? { level: 'caution' as const, text: '6 kt tailwind (METAR 020° 6 kt): a longer takeoff run, check the POH.' } : null));
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="HP RWY 19" onShow={jest.fn()} onClear={jest.fn()} windCheck={windCheck}/>);
  fireEvent.change(screen.getByRole('textbox', { name: 'Taxi clearance' }), { target: { value: 'A B HP RWY 19' } });
  expect(screen.getByTestId('taxi-wind')).toHaveTextContent('RWY 19: 6 kt tailwind (METAR 020° 6 kt): a longer takeoff run, check the POH.');
  fireEvent.change(screen.getByRole('textbox', { name: 'Taxi clearance' }), { target: { value: 'A B APRON' } });
  expect(screen.queryByTestId('taxi-wind')).toBeNull();
});
