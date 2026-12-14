import { asksAfter, flightEnded, stopAsking } from './feedbackPrompt';

beforeEach(() => localStorage.clear());

it('asks after the first 3 flights, then every 5th, and never once turned off', () => {
  expect([1, 2, 3, 4, 5, 6, 9, 10, 11, 15].map(asksAfter)).toEqual([true, true, true, false, true, false, false, true, false, true]);
  expect([flightEnded(), flightEnded(), flightEnded(), flightEnded(), flightEnded()]).toEqual([true, true, true, false, true]);
  stopAsking();
  for (let i = 0; i < 10; i++) expect(flightEnded()).toBe(false);
});
