import { QGSegment } from '@/components/qg-segment';
import { useTheme } from './theme-context';
import { STYLE_OPTIONS, THEME_OPTIONS, themeName } from './theme-options';

const OPTIONS = THEME_OPTIONS.map(({ value, label, icon: Icon }) => ({
  value,
  name: themeName(label),
  label: <Icon className="size-4" aria-hidden />,
}));

/** Segmented control: light, sand, dark, or follow the device. */
export function ThemeToggle() {
  const { preference, setPreference } = useTheme();
  return <QGSegment label="Tema" options={OPTIONS} value={preference} onChange={setPreference} />;
}

/** «Classico» or «Clear Glass», whatever the theme. */
export function StyleToggle() {
  const { style, setStyle } = useTheme();
  return <QGSegment label="Stile" options={STYLE_OPTIONS} value={style} onChange={setStyle} />;
}
