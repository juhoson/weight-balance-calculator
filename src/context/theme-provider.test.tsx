import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { resolveTheme, ThemeProvider } from './theme-provider';
import { ThemeToggle } from '../components/ThemeToggle';

const stockholm = { lat: 59.35, lon: 17.94 };
const noon = new Date('2026-12-05T11:00:00Z'), evening = new Date('2026-12-05T17:00:00Z');

test('auto: dark from sunset to sunrise at the departure; without one, as the device is set', () => {
  expect(resolveTheme('auto', stockholm, noon, true)).toBe('light');
  expect(resolveTheme('auto', stockholm, evening, false)).toBe('dark');
  expect(resolveTheme('auto', null, noon, true)).toBe('dark');
  expect(resolveTheme('auto', null, evening, false)).toBe('light');
  expect(resolveTheme('system', stockholm, evening, false)).toBe('dark'); // an earlier version's setting: auto
  expect(resolveTheme('light', stockholm, evening, true)).toBe('light');
  expect(resolveTheme('dark', stockholm, noon, false)).toBe('dark');
});

test('the button: auto, light, dark and round again, remembered', () => {
  localStorage.clear();
  render(<ThemeProvider><ThemeToggle/></ThemeProvider>);
  const button = () => screen.getByRole('button', { name: /^Colours:/ });
  expect(button()).toHaveAccessibleName(/^Colours: auto, (light|dark) now$/);
  fireEvent.click(button());
  expect(button()).toHaveAccessibleName('Colours: light');
  expect(document.documentElement).toHaveClass('light');
  fireEvent.click(button());
  expect(button()).toHaveAccessibleName('Colours: dark');
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
  fireEvent.click(button());
  expect(button()).toHaveAccessibleName(/^Colours: auto/);
});

test('the toolbar colour (the status bar in the apps) follows the colours', () => {
  localStorage.setItem('theme', 'light');
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.appendChild(meta);
  render(<ThemeProvider><ThemeToggle/></ThemeProvider>);
  expect(meta.content).toBe('#ffffff');
  fireEvent.click(screen.getByRole('button', { name: /^Colours:/ }));
  expect(meta.content).toBe('#020817');
  meta.remove();
});
