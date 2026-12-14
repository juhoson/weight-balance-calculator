import { render, screen } from '@testing-library/react';
import { TimesTable } from './DebriefPack';

const times = { offBlock: '2026-12-12T09:00:00Z', takeoff: '2026-12-12T09:10:00Z', landing: '2026-12-12T09:55:00Z', onBlock: '2026-12-12T10:00:00Z' };

it('the debrief counts the landings, touch-and-goes included', () => {
  render(<TimesTable times={{ ...times, landings: 4 }}/>);
  const row = screen.getByTestId('landings-count');
  expect(row).toHaveTextContent('Landings');
  expect(row).toHaveTextContent('4');
  expect(row).toHaveTextContent('touch-and-goes included');
  expect(screen.getByText('Landing (last of 4)')).toBeInTheDocument();
});

it('one landing is shown too; no takeoff recorded, no count', () => {
  const { rerender } = render(<TimesTable times={{ ...times, landings: 1 }}/>);
  expect(screen.getByTestId('landings-count')).toHaveTextContent('1');
  rerender(<TimesTable times={{ ...times, takeoff: null, landings: null }}/>);
  expect(screen.queryByTestId('landings-count')).toBeNull();
});
