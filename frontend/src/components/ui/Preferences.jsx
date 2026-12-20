// The theme switch (light / dark / same as the device), shown in every page's top bar.
import { Monitor, Moon, Sun } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext.jsx';
import { cx } from './index.jsx';

const THEMES = [['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'Same as device', Monitor]];


export function ThemeSwitch({ className }) {
  const { theme, setTheme, t } = usePreferences();
  const i = THEMES.findIndex(([id]) => id === theme);
  const [id, label, Icon] = THEMES[i < 0 ? 2 : i];
  const next = THEMES[(Math.max(0, i) + 1) % THEMES.length];
  return (
    <button type="button" onClick={() => setTheme(next[0])} className={cx('text-ink-soft hover:text-ink grid size-10 cursor-pointer place-items-center rounded-md transition-colors hover:bg-[var(--color-sand)]', className)}
      aria-label={`${t('Theme')}: ${t(label)}`} title={`${t('Theme')}: ${t(label)}`} data-theme-choice={id}>
      <Icon size={17} aria-hidden />
    </button>
  );
}

export function PreferenceSwitches({ className }) {
  return <span className={cx('flex items-center', className)}><ThemeSwitch /></span>;
}
