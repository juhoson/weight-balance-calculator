import { render, screen } from '@testing-library/react';
import WindRose from './WindRose';
import { windRose } from '../../lib/wind';

it('runway up, the arrow from the left for a wind from the left, the METAR wind and head and cross under it', () => {
  // ESSX 05 (050°), 330°/12G22.
  render(<WindRose rose={windRose('05', 50, { windDirTrue: 330, windKt: 12, gustKt: 22 })!}/>);
  expect(screen.getByTestId('horizon-wind-rose')).toHaveTextContent('330°/12G22');
  expect(screen.getByTestId('horizon-wind-parts')).toHaveTextContent('2 head · 12 cross L');
  // 330 - 050: turned 280°, i.e. 80° to the left of runway up.
  expect(screen.getByTestId('horizon-wind-arrow').getAttribute('transform')).toBe('rotate(280)');
});

it('a tailwind says tail; calm says so with no arrow', () => {
  const { unmount } = render(<WindRose rose={windRose('23', 230, { windDirTrue: 50, windKt: 6, gustKt: null })!}/>);
  expect(screen.getByTestId('horizon-wind-parts')).toHaveTextContent('6 tail');
  unmount();
  render(<WindRose rose={windRose('05', 50, { windDirTrue: null, windKt: 1, gustKt: null })!}/>);
  expect(screen.getByTestId('horizon-wind-rose')).toHaveTextContent('Calm');
  expect(screen.queryByTestId('horizon-wind-arrow')).toBeNull();
});

it('compact (a phone): one row, the short head and cross', () => {
  render(<WindRose compact rose={windRose('23', 232, { windDirTrue: 310, windKt: 7, gustKt: null })!}/>);
  expect(screen.getByTestId('horizon-wind-rose')).toHaveTextContent('310°/7');
  expect(screen.getByTestId('horizon-wind-parts')).toHaveTextContent('1H 7R');
});
