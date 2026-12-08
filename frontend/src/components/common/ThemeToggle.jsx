import { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Sparkles, Monitor, ChevronDown, Check, Palette, Wand2, Gauge } from 'lucide-react';
import {
  useTheme,
  THEMES,
  THEME_CONFIG,
  ACCENTS,
  ACCENT_CONFIG,
} from '../../hooks/useTheme.jsx';
import clsx from 'clsx';

// Icon mapping
const IconMap = {
  Sun,
  Moon,
  Sparkles,
  Monitor,
};

// Get icon component for theme
const getThemeIcon = (theme, className = 'w-5 h-5') => {
  const config = THEME_CONFIG[theme];
  const Icon = IconMap[config?.icon] || Sun;
  return <Icon className={className} />;
};

const MODE_ORDER = [THEMES.LIGHT, THEMES.DARK, THEMES.UNIVERSE, THEMES.SYSTEM];
const ACCENT_ORDER = Object.values(ACCENTS);

// Simple Toggle Button (cycles through themes)
export const ThemeToggleButton = ({ className = '' }) => {
  const { resolvedTheme, cycleTheme, accent } = useTheme();

  return (
    <button
      onClick={cycleTheme}
      className={clsx(
        'pressable group relative inline-flex h-10 w-10 items-center justify-center rounded-xl',
        'border border-border/60 bg-card/60 backdrop-blur-xl',
        'hover:border-primary/40 hover:shadow-lg hover:shadow-primary/15',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        className
      )}
      title={`Current theme: ${THEME_CONFIG[resolvedTheme]?.label} · ${ACCENT_CONFIG[accent]?.label}`}
      aria-label="Toggle theme"
    >
      <div className="relative h-5 w-5">
        <Sun
          className={clsx(
            'absolute inset-0 h-5 w-5 text-amber-500 transition-all duration-300',
            resolvedTheme === THEMES.LIGHT
              ? 'rotate-0 scale-100 opacity-100'
              : 'rotate-90 scale-0 opacity-0'
          )}
        />
        <Moon
          className={clsx(
            'absolute inset-0 h-5 w-5 text-sky-400 transition-all duration-300',
            resolvedTheme === THEMES.DARK
              ? 'rotate-0 scale-100 opacity-100'
              : '-rotate-90 scale-0 opacity-0'
          )}
        />
        <Sparkles
          className={clsx(
            'absolute inset-0 h-5 w-5 text-fuchsia-400 transition-all duration-300',
            resolvedTheme === THEMES.UNIVERSE
              ? 'rotate-0 scale-100 opacity-100'
              : 'rotate-90 scale-0 opacity-0'
          )}
        />
      </div>
    </button>
  );
};

// Dropdown Theme Selector
export const ThemeDropdown = ({ className = '' }) => {
  const { theme, resolvedTheme, setTheme, accent, setAccent } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close on escape key
  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  return (
    <div className={clsx('relative', className)} ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={clsx(
          'pressable group flex h-10 items-center gap-2 rounded-xl px-2.5',
          'border border-border/60 bg-card/60 backdrop-blur-xl',
          'hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
        )}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {getThemeIcon(resolvedTheme, 'h-3.5 w-3.5')}
          <span
            className="absolute -bottom-1 -right-1 h-2.5 w-2.5 rounded-full border border-card"
            style={{ background: ACCENT_CONFIG[accent]?.swatch }}
          />
        </span>
        <span className="hidden text-xs font-semibold text-foreground sm:inline">
          {THEME_CONFIG[theme]?.label}
        </span>
        <ChevronDown
          className={clsx('h-3.5 w-3.5 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')}
        />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />

          <div className="absolute right-0 z-50 mt-2 w-[21rem] overflow-hidden rounded-2xl border border-border/60 bg-card/95 shadow-2xl backdrop-blur-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="icon-tile h-8 w-8 rounded-lg">
                  <Palette className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">Appearance</p>
                  <p className="text-[11px] text-muted-foreground">Mode + accent palette</p>
                </div>
              </div>
              <span className="chip text-[10px]">
                <Gauge className="h-3 w-3" /> 4 × 6
              </span>
            </div>

            <div className="p-3">
              <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Mode</p>
              <div className="grid grid-cols-2 gap-1.5">
                {MODE_ORDER.map((themeOption) => {
                  const config = THEME_CONFIG[themeOption];
                  const isSelected = theme === themeOption;
                  return (
                    <button
                      key={themeOption}
                      onClick={() => setTheme(themeOption)}
                      className={clsx(
                        'group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all duration-200',
                        isSelected
                          ? 'border-primary/40 bg-primary/10 text-foreground shadow-sm'
                          : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-muted/60 hover:text-foreground'
                      )}
                      role="option"
                      aria-selected={isSelected}
                    >
                      <span
                        className={clsx(
                          'flex h-7 w-7 flex-none items-center justify-center rounded-lg',
                          isSelected ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {getThemeIcon(themeOption, 'h-3.5 w-3.5')}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold">{config.label}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">{config.description}</span>
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 flex-none text-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-border/50 p-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Accent</p>
                <span className="text-[10px] text-muted-foreground">{ACCENT_CONFIG[accent]?.label}</span>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                {ACCENT_ORDER.map((accentOption) => {
                  const config = ACCENT_CONFIG[accentOption];
                  const isSelected = accent === accentOption;
                  return (
                    <button
                      key={accentOption}
                      onClick={() => setAccent(accentOption)}
                      title={`${config.label} — ${config.description}`}
                      aria-label={`${config.label} accent`}
                      className={clsx(
                        'group relative flex h-9 flex-1 items-center justify-center rounded-lg transition-all duration-200',
                        isSelected ? 'ring-2 ring-primary/60 ring-offset-1 ring-offset-card' : 'hover:-translate-y-0.5'
                      )}
                    >
                      <span
                        className="h-6 w-full rounded-md shadow-inner"
                        style={{
                          background: `linear-gradient(135deg, ${config.swatch}, ${config.swatchAlt})`,
                        }}
                      />
                      {isSelected && (
                        <Check className="absolute h-3.5 w-3.5 text-white drop-shadow" />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 px-1 text-[10px] leading-relaxed text-muted-foreground">
                {ACCENT_CONFIG[accent]?.description} · remembered on this device.
              </p>
            </div>

            <div className="flex items-center gap-2 border-t border-border/50 bg-muted/30 px-4 py-2.5 text-[11px] text-muted-foreground">
              <Wand2 className="h-3.5 w-3.5 text-primary" />
              Try <span className="font-semibold text-foreground">Universe</span> with{' '}
              <span className="font-semibold text-foreground">Violet</span> for the full cosmic look.
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// Segmented Theme Control
export const ThemeSegmented = ({ className = '' }) => {
  const { theme, setTheme } = useTheme();
  const themes = [THEMES.LIGHT, THEMES.DARK, THEMES.UNIVERSE];

  return (
    <div className={clsx('inline-flex rounded-xl border border-border/60 bg-muted/50 p-1 backdrop-blur', className)}>
      {themes.map((themeOption) => {
        const isSelected = theme === themeOption;
        return (
          <button
            key={themeOption}
            onClick={() => setTheme(themeOption)}
            className={clsx(
              'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-300',
              isSelected
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {getThemeIcon(themeOption, 'w-4 h-4')}
            <span className="hidden sm:inline">{THEME_CONFIG[themeOption].label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default ThemeToggleButton;
