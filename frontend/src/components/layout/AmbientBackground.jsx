import {
  IndianRupee,
  TrendingUp,
  Wallet,
  Receipt,
  FileText,
  PieChart,
  Calculator,
  CreditCard,
  Coins,
  BarChart3,
  Landmark,
  ShieldCheck,
  Percent,
  Banknote,
} from 'lucide-react';
import clsx from 'clsx';

/**
 * AmbientBackground
 * Decorative, non-interactive atmosphere for the whole product:
 * aurora wash, faint ledger grid and floating financial glyphs.
 * Purely presentational — it never intercepts pointer events.
 */
const GLYPHS = [
  { Icon: IndianRupee, top: '9%', left: '5%', size: 46, duration: 11, delay: 0, tone: 'primary', chip: true },
  { Icon: TrendingUp, top: '18%', right: '7%', size: 34, duration: 9, delay: 1.2, tone: 'secondary' },
  { Icon: PieChart, top: '38%', left: '3%', size: 30, duration: 12, delay: 0.6, tone: 'primary' },
  { Icon: Wallet, top: '58%', right: '4%', size: 42, duration: 10, delay: 2.1, tone: 'accent', chip: true },
  { Icon: Receipt, bottom: '16%', left: '8%', size: 36, duration: 13, delay: 1.6, tone: 'secondary' },
  { Icon: FileText, top: '7%', left: '46%', size: 26, duration: 14, delay: 0.9, tone: 'primary' },
  { Icon: Calculator, bottom: '10%', right: '10%', size: 38, duration: 11.5, delay: 0.3, tone: 'primary', chip: true },
  { Icon: CreditCard, top: '72%', left: '44%', size: 28, duration: 15, delay: 2.4, tone: 'accent' },
  { Icon: Coins, top: '28%', left: '22%', size: 24, duration: 10.5, delay: 1.8, tone: 'secondary' },
  { Icon: BarChart3, bottom: '30%', right: '20%', size: 30, duration: 12.5, delay: 0.2, tone: 'primary' },
  { Icon: Landmark, top: '46%', right: '26%', size: 24, duration: 16, delay: 2.8, tone: 'secondary' },
  { Icon: ShieldCheck, bottom: '8%', left: '36%', size: 34, duration: 13.5, delay: 1.1, tone: 'primary', chip: true },
  { Icon: Percent, top: '14%', right: '34%', size: 22, duration: 9.5, delay: 0.5, tone: 'accent' },
  { Icon: Banknote, bottom: '44%', left: '16%', size: 26, duration: 14.5, delay: 2.2, tone: 'primary' },
];

const TONE_CLASS = {
  primary: '',
  secondary: 'floating-glyph--secondary',
  accent: 'floating-glyph--accent',
};

const AmbientBackground = ({ variant = 'app', density = 'normal', className = '' }) => {
  const visibleGlyphs =
    density === 'minimal' ? GLYPHS.slice(0, 6) : density === 'rich' ? GLYPHS : GLYPHS.slice(0, 10);

  return (
    <div
      className={clsx('aurora-field', className)}
      aria-hidden="true"
      data-variant={variant}
    >
      <div className="aurora-blob aurora-blob--one" />
      <div className="aurora-blob aurora-blob--two" />
      <div className="aurora-blob aurora-blob--three" />
      <div className="aurora-field__grid" />

      {visibleGlyphs.map(({ Icon, top, right, bottom, left, size, duration, delay, tone, chip }, index) => (
        <div
          key={index}
          className={clsx('floating-glyph', TONE_CLASS[tone], chip && 'floating-glyph--chip')}
          style={{
            top,
            right,
            bottom,
            left,
            width: chip ? undefined : size,
            height: chip ? undefined : size,
            '--glyph-duration': `${duration}s`,
            '--glyph-delay': `${delay}s`,
            '--glyph-opacity': variant === 'auth' ? 0.5 : 0.32,
          }}
        >
          <Icon style={chip ? { width: size * 0.8, height: size * 0.8 } : undefined} />
        </div>
      ))}
    </div>
  );
};

export default AmbientBackground;
