import { Moon, Sun, SunMoon } from 'lucide-react';
import { Button } from './ui/Button';
import { useTheme } from '../context/theme-provider';

/** Colours: auto (dark after sunset at the departure) → light → dark → auto. */
export function ThemeToggle() {
  const { theme, setTheme, resolved } = useTheme();
  const auto = theme === 'auto' || theme === 'system';
  const next = auto ? 'light' : theme === 'light' ? 'dark' : 'auto';
  const now = auto ? `auto, ${resolved} now` : theme;
  const Icon = auto ? SunMoon : theme === 'dark' ? Moon : Sun;
  return (
    <Button
      variant="outline"
      size="icon"
      className="relative h-9 w-9"
      onClick={() => setTheme(next)}
      aria-label={`Colours: ${now}`}
      title={`Colours: ${auto ? 'auto: dark from sunset to sunrise at the departure (without a route, as the device is set)' : theme}. Tap for ${next}.`}
    >
      <Icon className="h-[1.2rem] w-[1.2rem]"/>
    </Button>
  );
}
