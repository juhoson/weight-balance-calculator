import { fireEvent, render, screen } from '@testing-library/react';
import CompanyFooter from './CompanyFooter';

jest.mock('../api/backend', () => ({ sendFeedback: jest.fn(() => Promise.resolve({ id: 1 })) }));

it('"Send feedback" in the footer opens the feedback form', async () => {
  render(<CompanyFooter/>);
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  expect(await screen.findByText('How is the app working for you?')).toBeInTheDocument();
});
