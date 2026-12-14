import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import FeedbackCard from './FeedbackCard';
import { sendFeedback } from '../../api/backend';

jest.mock('../../api/backend', () => ({ sendFeedback: jest.fn(() => Promise.resolve({ id: 1 })) }));

const points = [{ lat: 59.6, lon: 16.6, altFt: 30, at: 1 }, { lat: 59.61, lon: 16.62, altFt: 500, at: 2 }];

beforeEach(() => { (sendFeedback as jest.Mock).mockClear(); localStorage.clear(); });

it('sends the rating, what did not work and the words, and the track only when ticked', async () => {
  render(<FeedbackCard asked flightName="ESOW → ESSX" points={points}/>);
  expect(screen.getByRole('button', { name: 'Send feedback' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Something wasn't right/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Horizon view' }));
  fireEvent.change(screen.getByLabelText('Anything else'), { target: { value: 'Runway hard to see' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  await screen.findByText(/feedback was sent/);
  expect(sendFeedback).toHaveBeenCalledWith(expect.objectContaining({
    rating: 'bad', issues: ['horizon'], message: 'Runway hard to see', platform: 'web', flightName: 'ESOW → ESSX', track: null,
  }));
});

it('includes the track when chosen; a link only when not asked; can be turned off', async () => {
  const { unmount } = render(<FeedbackCard asked flightName="x" points={points}/>);
  fireEvent.click(screen.getByRole('button', { name: /Went well/ }));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  await waitFor(() => expect(sendFeedback).toHaveBeenCalledWith(expect.objectContaining({ rating: 'good', track: points })));
  unmount();

  render(<FeedbackCard asked={false} flightName="x" points={points}/>);
  expect(screen.queryByTestId('feedback-card')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Feedback on the app' }));
  expect(screen.getByTestId('feedback-card')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: "Don't ask after flights" })).toBeNull();
});

it("\"Don't ask after flights\" stops the asking", () => {
  render(<FeedbackCard asked flightName="x" points={points}/>);
  fireEvent.click(screen.getByRole('button', { name: "Don't ask after flights" }));
  expect(JSON.parse(localStorage.getItem('navFeedback.v1') ?? '{}').off).toBe(true);
});

it('from the footer: about the whole app, the planner\'s parts to tick, no flight, no "don\'t ask"', async () => {
  const sent = jest.fn();
  render(<FeedbackCard asked={false} anywhere flightName={null} points={[]} onSent={sent}/>);
  expect(screen.getByText('How is the app working for you?')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button', { name: "Don't ask after flights" })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Weight and balance' }));
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  await screen.findByText(/feedback was sent/);
  expect(sendFeedback).toHaveBeenCalledWith(expect.objectContaining({ issues: ['wb'], flightName: null, track: null }));
  expect(sent).toHaveBeenCalled();
});
