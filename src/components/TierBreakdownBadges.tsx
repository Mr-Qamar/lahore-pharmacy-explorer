import { OPERATING_CATEGORIES, OPERATING_CATEGORY_CONFIG } from '../utils/geoUtils';
import type { OperatingCategory } from '../types';

interface TierBreakdownBadgesProps {
  counts: Record<OperatingCategory, number>;
  selectedCategories: OperatingCategory[];
  compact?: boolean;
  className?: string;
}

const COMPACT_LABELS: Record<OperatingCategory, string> = {
  '24_hours': '24h',
  '20_hours': '20h+',
  '15_hours': '15h+',
  '12_hours': '12h+',
  unknown: 'Unk',
};

/**
 * Renders color-coded pharmacy count pills grouped by operating hours tier.
 */
export function TierBreakdownBadges({
  counts,
  selectedCategories,
  compact = false,
  className = '',
}: TierBreakdownBadgesProps) {
  const visibleTiers = OPERATING_CATEGORIES.filter(
    (cat) => counts[cat] > 0 || selectedCategories.includes(cat)
  );

  if (visibleTiers.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`.trim()}>
      {visibleTiers.map((cat) => {
        const cfg = OPERATING_CATEGORY_CONFIG[cat];
        const label = compact ? COMPACT_LABELS[cat] : cfg.shortLabel;
        return (
          <span
            key={cat}
            title={`${cfg.shortLabel}: ${counts[cat]} pharmacies`}
            className={`inline-flex items-center gap-1 rounded border font-semibold ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[9.5px]'
            } ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: cfg.color }}
            />
            <span>{label}:</span>
            <span className="font-mono font-bold text-white">{counts[cat]}</span>
          </span>
        );
      })}
    </div>
  );
}
