import { fireEvent, render, screen } from '@testing-library/react';
import TaxiClearance from './TaxiClearance';
import type { AirportLayout } from '../../lib/airportLayout';
import esow from '../../lib/__fixtures__/layout-ESOW.json';
import koping from '../../lib/__fixtures__/layout-ESVQ.json';

const apron: [number, number] = [59.588304, 16.625953];

it('taps the taxiways in order and where to; shows the route found before it is used', () => {
  const onShow = jest.fn();
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="HP RWY 19" onShow={onShow} onClear={jest.fn()}/>);
  fireEvent.click(screen.getByTestId('taxiway-A'));
  fireEvent.click(screen.getByTestId('taxiway-B'));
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

it('a grass strip: backtracking along the runway said so; with nothing mapped to go to, the chart', () => {
  const kop = koping as AirportLayout;
  const rw = kop.features.find(f => f.kind === 'runway')!.points as Array<[number, number]>;
  const middle: [number, number] = [(rw[0][0] + rw[rw.length - 1][0]) / 2, (rw[0][1] + rw[rw.length - 1][1]) / 2];
  const { unmount } = render(<TaxiClearance code="ESVQ" layout={kop} from={middle} current={null} suggested="HP RWY 07" onShow={jest.fn()} onClear={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'HP RWY 07' }));
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('backtrack to RWY 07');
  expect(screen.getByTestId('taxi-backtrack')).toHaveTextContent('Along the runway to its end (backtrack)');
  unmount();
  // Without the hangars: no apron, nothing to go to.
  const bare = { ...kop, features: kop.features.filter(f => f.kind === 'runway') };
  render(<TaxiClearance code="ESVQ" layout={bare} from={middle} current={null} suggested="APRON" onShow={jest.fn()} onClear={jest.fn()}/>);
  fireEvent.change(screen.getByRole('textbox', { name: 'Taxi clearance' }), { target: { value: 'APRON' } });
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('No taxiways are mapped at ESVQ, nor an apron or hangars: taxi by the field\'s chart.');
});

// Just landed on 01, rolling north past the B exit (0.8 NM from the threshold): C is ahead.
const rollout: [number, number] = [59.58867, 16.63339];

it('only where to: the shortest way along the taxiways, named, off the runway ahead', () => {
  const onShow = jest.fn();
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={rollout} current={null} suggested="APRON 4" trackDeg={12}
    onShow={onShow} onClear={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: /Apron 4/ }));
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('C → A → apron 4');
  expect(screen.getByTestId('taxi-suggested')).toHaveTextContent('No taxiways given: the shortest way from here, via C A.');
  // Not a few metres off the runway to the apron's nearest corner (the flight of 12 Dec 2026).
  expect(screen.getByTestId('taxi-preview')).not.toHaveTextContent(/· [1-9]0 m/);
  expect(screen.getByTestId('taxiway-C')).toHaveAccessibleName(/suggested/);
  fireEvent.click(screen.getByRole('button', { name: 'Show the route' }));
  expect(onShow).toHaveBeenCalledWith('C A APRON 4', expect.objectContaining({ endName: 'apron 4' }));
});

it('a taxiway tapped goes in where it fits, tapped again it comes out; a destination tapped takes the old one\'s place', () => {
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="HP RWY 19" onShow={jest.fn()} onClear={jest.fn()}/>);
  const box = screen.getByLabelText('Taxi clearance');
  fireEvent.change(box, { target: { value: 'C HP RWY 19' } });
  // From apron 4, A gets onto C: suggested, and added in front.
  expect(screen.getByTestId('taxi-suggested')).toHaveTextContent('Getting onto it: A → C');
  fireEvent.click(screen.getByRole('button', { name: 'Add A' }));
  expect(box).toHaveValue('A C HP RWY 19');
  expect(screen.getByTestId('taxiway-A')).toHaveAccessibleName(/number 1 in the clearance/);
  // Out, and in again by tapping: before C, not after it.
  fireEvent.click(screen.getByTestId('taxiway-A'));
  expect(box).toHaveValue('C HP RWY 19');
  fireEvent.click(screen.getByTestId('taxiway-A'));
  expect(box).toHaveValue('A C HP RWY 19');
  fireEvent.click(screen.getByRole('button', { name: /Apron 2/ }));
  expect(box).toHaveValue('A C APRON 2');
});

it('the taxiways nearest are marked with how far', () => {
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={rollout} current={null} suggested="APRON 4" onShow={jest.fn()} onClear={jest.fn()}/>);
  const marked = screen.getAllByRole('button', { name: /m away/ });
  expect(marked.length).toBeGreaterThan(0);
  expect(marked.length).toBeLessThanOrEqual(3);
});

it('nothing typed: the way to where it is likely to go, suggested, and can be shown', () => {
  const onShow = jest.fn();
  render(<TaxiClearance code="ESOW" layout={esow as AirportLayout} from={apron} current={null} suggested="HP RWY 19" onShow={onShow} onClear={jest.fn()}/>);
  expect(screen.getByTestId('taxi-preview')).toHaveTextContent('A → F → holding point RWY 19');
  expect(screen.getByTestId('taxi-suggested')).toHaveTextContent('Suggested: the shortest way from here, via A F.');
  fireEvent.click(screen.getByRole('button', { name: 'Show the route' }));
  expect(onShow).toHaveBeenCalledWith('A F HP RWY 19', expect.objectContaining({ endName: 'holding point RWY 19' }));
});
