import type { ReactNode } from 'react';
import { useUiMode } from '../utils/uiMode';
import type { PlotZone } from './gardenEngine';

/**
 * @file src/garden/CropIcon.tsx
 * @brief Custom crisp inline SVG botanical icons for every crop in AveroVerse Garden.
 */

export const DEDICATED_CROP_ICON_IDS = [
  'cabbage',
  'green_bean',
  'tomato',
  'water_spinach',
  'taro',
  'mango',
  'pomelo',
  'lettuce',
  'scallion',
  'carrot',
  'cucumber',
  'bitter_melon',
  'chili',
  'watermelon',
  'water_celery',
  'lotus',
  'guava',
  'rambutan',
  'durian',
  'coriander',
  'basil',
  'garlic',
  'sweet_corn',
  'sweet_potato',
  'strawberry',
  'luffa',
  'pumpkin',
  'passion_fruit',
  'water_lily',
  'water_chestnut',
  'glutinous_rice',
  'longan',
  'star_apple',
  'mangosteen',
  'rosemary',
  'thyme',
  'parsley',
  'spinach',
  'broccoli',
  'beetroot',
  'baby_potato',
  'asparagus',
  'zucchini',
  'wine_grape',
  'watercress',
  'lemon',
] as const;

const DEDICATED_CROP_ICON_SET = new Set<string>(DEDICATED_CROP_ICON_IDS);

/**
 * @brief Checks whether a dedicated botanical SVG illustration exists for the given crop ID.
 * @param cropId Unique crop identifier from CROPS or D1.
 * @return True when a custom SVG artwork is registered for the crop.
 */
export function hasDedicatedCropIcon(cropId: string): boolean {
  return DEDICATED_CROP_ICON_SET.has(cropId);
}

/**
 * @brief Resolves badge border and tint classes matching a crop's agricultural zone.
 * @param zone Optional plot zone ('annual' | 'wetland' | 'perennial').
 * @return Tailwind utility classes for the icon container badge.
 */
function resolveZoneBadgeClass(zone?: PlotZone): string {
  if (zone === 'perennial') return 'border-amber-500/35 bg-amber-500/10';
  if (zone === 'wetland') return 'border-cyan-500/35 bg-cyan-500/10';
  return 'border-emerald-500/35 bg-emerald-500/10';
}

/**
 * @brief Renders the SVG vector shapes specific to a crop ID inside a 24x24 viewBox.
 * @param cropId Unique crop identifier.
 * @return SVG shape primitives representing the crop.
 */
function renderCropSvgArtwork(cropId: string): ReactNode {
  switch (cropId) {
    case 'cabbage':
      return (
        <>
          <circle cx="12" cy="13" r="8" fill="#4ade80" stroke="#15803d" strokeWidth="1.4" />
          <path d="M6.5 11.5C8 8 11.5 7 15 9.5C12.5 12 12 16 12 19.5" fill="#86efac" stroke="#15803d" strokeWidth="1.2" />
          <path d="M17.5 12.5C16.5 9.5 13 10.5 10.5 14" fill="none" stroke="#166534" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'green_bean':
      return (
        <>
          <path
            d="M5 17C6.5 10.5 11 6.5 16.5 5C17 7.5 14 14 7.5 18.5C6.2 19.2 4.8 18.2 5 17Z"
            fill="#22c55e"
            stroke="#166534"
            strokeWidth="1.3"
          />
          <path
            d="M9.5 19.5C12 13.5 15.5 10 19.5 8.5C19.8 11 17 16.5 11.5 20.2C10.2 20.8 9.2 20.2 9.5 19.5Z"
            fill="#4ade80"
            stroke="#166534"
            strokeWidth="1.3"
          />
          <circle cx="10.5" cy="12" r="0.9" fill="#dcfce7" />
          <circle cx="14.5" cy="14.5" r="0.9" fill="#dcfce7" />
        </>
      );
    case 'tomato':
      return (
        <>
          <circle cx="12" cy="13.5" r="7.5" fill="#ef4444" stroke="#991b1b" strokeWidth="1.4" />
          <path d="M8.5 11.5C9 10 10.2 9.2 11.5 9.2" stroke="#fca5a5" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M12 4.2V7.2M9 6.5L12 7.5L15 6.5M9.5 8.5L12 7.5L14.5 8.5" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
        </>
      );
    case 'water_spinach':
      return (
        <>
          <path d="M8 20V9M12 20V5M16 20V10" stroke="#16a34a" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M8 9L4.5 11.5L8 12.5Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M12 5L8.5 8.5L12 9.5L15.5 8.5Z" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M16 10L19.5 12.5L16 13.5Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.1" strokeLinejoin="round" />
        </>
      );
    case 'taro':
      return (
        <>
          <path d="M12 4C9.5 4 7.5 6 8.5 8.5C10.5 7 13.5 7 15.5 8.5C16.5 6 14.5 4 12 4Z" fill="#22c55e" stroke="#166534" strokeWidth="1.2" />
          <ellipse cx="12" cy="15" rx="6.2" ry="5.5" fill="#a855f7" stroke="#581c87" strokeWidth="1.4" />
          <path d="M7.5 13.5C10 14.5 14 14.5 16.5 13.5M8 16.8C10.5 17.5 13.5 17.5 16 16.8" stroke="#e9d5ff" strokeWidth="1.1" strokeLinecap="round" />
        </>
      );
    case 'mango':
      return (
        <>
          <path
            d="M14.5 5.5C18.5 6.5 19.5 11.5 17 15.5C14.5 19.5 8.5 20.5 6.5 18C4.8 15.8 7 12.5 8.5 9.5C10 6.8 11.8 4.8 14.5 5.5Z"
            fill="#facc15"
            stroke="#ca8a04"
            strokeWidth="1.4"
          />
          <path d="M13 5.5L14 3.2M14 4.2C16.5 3.2 18.5 4.2 18.5 5.8C16.5 6.2 15 5.5 14 4.2Z" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'pomelo':
      return (
        <>
          <path
            d="M12 6.5C14.5 6.5 15.5 8.5 17 10.5C19 13 18.5 18.5 12 19.5C5.5 18.5 5 13 7 10.5C8.5 8.5 9.5 6.5 12 6.5Z"
            fill="#84cc16"
            stroke="#3f6212"
            strokeWidth="1.4"
          />
          <path d="M12 6.5V3.5M12 4.5C14.8 3.5 17 4.2 17.2 6C15 6.5 13.2 5.8 12 4.5Z" fill="#22c55e" stroke="#166534" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'lettuce':
      return (
        <>
          <path
            d="M7 17.5C4.5 15.5 4.5 11.5 7 9.5C7.5 6.5 10.5 5 13 6C15.5 5 18.5 7 18 10C20 12 19.5 16 17 17.5C14.5 19.5 9.5 19.5 7 17.5Z"
            fill="#86efac"
            stroke="#15803d"
            strokeWidth="1.4"
          />
          <path d="M8.5 15.5C9.5 12 12 11 12 18.2M15.5 15C14.5 12 12 11 12 18.2" stroke="#16a34a" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'scallion':
      return (
        <>
          <ellipse cx="9.5" cy="18.2" rx="2.3" ry="2.6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
          <ellipse cx="14.5" cy="18.2" rx="2.3" ry="2.6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
          <path d="M9.5 15.8L7.5 5.5M9.5 15.8L11.2 4.5M14.5 15.8L13.2 5M14.5 15.8L17 6.5" stroke="#22c55e" strokeWidth="1.9" strokeLinecap="round" />
        </>
      );
    case 'carrot':
      return (
        <>
          <path d="M12 7L9.5 3.5M12 7V3M12 7L14.5 3.8" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
          <path
            d="M8.2 8.2C8.2 7 15.8 7 15.8 8.2L12.6 20.2C12.4 20.8 11.6 20.8 11.4 20.2L8.2 8.2Z"
            fill="#fb923c"
            stroke="#c2410c"
            strokeWidth="1.4"
          />
          <path d="M10 11.2H13M10.8 14.5H13.4" stroke="#9a3412" strokeWidth="1.1" strokeLinecap="round" />
        </>
      );
    case 'cucumber':
      return (
        <>
          <rect
            x="4.5"
            y="9.5"
            width="15"
            height="5.5"
            rx="2.75"
            transform="rotate(-28 12 12.25)"
            fill="#16a34a"
            stroke="#14532d"
            strokeWidth="1.4"
          />
          <circle cx="9.5" cy="13.5" r="0.8" fill="#bbf7d0" />
          <circle cx="12.5" cy="11.8" r="0.8" fill="#bbf7d0" />
          <circle cx="15" cy="10.2" r="0.8" fill="#bbf7d0" />
        </>
      );
    case 'bitter_melon':
      return (
        <>
          <path
            d="M12 5C15.5 5.5 17 9 16.5 13C16 17 14 19.5 12 20C10 19.5 8 17 7.5 13C7 9 8.5 5.5 12 5Z"
            fill="#22c55e"
            stroke="#14532d"
            strokeWidth="1.4"
          />
          <path d="M12 5V3M10.2 8.5V16.5M13.8 8.5V16.5" stroke="#15803d" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="1.5 2" />
        </>
      );
    case 'chili':
      return (
        <>
          <path d="M14.5 5C15 3.6 16.5 3.2 17.5 3.8" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
          <path
            d="M12.5 5.8C15.5 5.8 16.8 8.5 15 12.5C13.2 16.5 9 19 6 19.2C7.8 16.8 9.2 13.8 9.8 10.2C10.2 7.5 10.8 5.8 12.5 5.8Z"
            fill="#dc2626"
            stroke="#7f1d1d"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </>
      );
    case 'watermelon':
      return (
        <>
          <circle cx="12" cy="12.5" r="8" fill="#15803d" stroke="#052e16" strokeWidth="1.4" />
          <path d="M9 5.3C8 9.5 8 15.5 9 19.7M15 5.3C16 9.5 16 15.5 15 19.7M12 4.5V20.5" stroke="#86efac" strokeWidth="1.2" />
          <path d="M12 12.5L18.5 12.5A6.5 6.5 0 0 1 12 19Z" fill="#ef4444" stroke="#dcfce7" strokeWidth="1" />
        </>
      );
    case 'water_celery':
      return (
        <>
          <path d="M9 20L8 10M12 20V8M15 20L16 10" stroke="#10b981" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="7.5" cy="8.5" r="2.2" fill="#34d399" stroke="#047857" strokeWidth="1.1" />
          <circle cx="12" cy="6.5" r="2.5" fill="#6ee7b7" stroke="#047857" strokeWidth="1.1" />
          <circle cx="16.5" cy="8.5" r="2.2" fill="#34d399" stroke="#047857" strokeWidth="1.1" />
        </>
      );
    case 'lotus':
      return (
        <>
          <ellipse cx="12" cy="17.5" rx="8" ry="2.6" fill="#22c55e" stroke="#15803d" strokeWidth="1.3" />
          <path d="M12 15.5C9.5 12 9.5 7 12 4.5C14.5 7 14.5 12 12 15.5Z" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" />
          <path d="M11.5 15.5C7.5 14 5.5 10 7 7C9.5 8.5 10.8 11.5 11.5 15.5Z" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.2" />
          <path d="M12.5 15.5C16.5 14 18.5 10 17 7C14.5 8.5 13.2 11.5 12.5 15.5Z" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.2" />
        </>
      );
    case 'guava':
      return (
        <>
          <path d="M12 6.5V3.8M12 4.8C14.5 3.8 16.5 4.5 16.5 6C14.5 6.4 13 5.8 12 4.8Z" fill="#22c55e" stroke="#166534" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="12" cy="13.5" r="6.8" fill="#a3e635" stroke="#3f6212" strokeWidth="1.4" />
          <circle cx="12" cy="14.2" r="3" fill="#fda4af" opacity="0.7" />
        </>
      );
    case 'rambutan':
      return (
        <>
          <path
            d="M12 3.5V5.5M12 19.5V21.5M4 12.5H6M18 12.5H20M6.2 6.8L7.8 8.3M16.2 16.7L17.8 18.2M17.8 6.8L16.2 8.3M7.8 16.7L6.2 18.2"
            stroke="#ef4444"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12.5" r="6.2" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.4" />
          <circle cx="10.2" cy="10.8" r="1.4" fill="#fca5a5" opacity="0.75" />
        </>
      );
    case 'durian':
      return (
        <>
          <path d="M12 3.5V6" stroke="#78350f" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M12 6L14.5 7.2L17 6.8L17.2 9.5L19 11.5L17.5 14L18.2 16.5L15.8 18L14 20.2L12 19.2L10 20.2L8.2 18L5.8 16.5L6.5 14L5 11.5L6.8 9.5L7 6.8L9.5 7.2Z"
            fill="#eab308"
            stroke="#713f12"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M12 8V18" stroke="#854d0e" strokeWidth="1.1" strokeLinecap="round" />
        </>
      );
    case 'coriander':
      return (
        <>
          <path d="M12 20V11M12 14L8.5 10M12 13L15.5 9.5" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="8.5" r="2.6" fill="#4ade80" stroke="#15803d" strokeWidth="1.2" />
          <circle cx="12" cy="6.5" r="2.8" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" />
          <circle cx="16" cy="8.5" r="2.6" fill="#4ade80" stroke="#15803d" strokeWidth="1.2" />
        </>
      );
    case 'basil':
      return (
        <>
          <path d="M12 20V10" stroke="#15803d" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M12 12C8.5 12 6.5 9.5 7 7C9.5 6.8 11.5 8.8 12 12Z" fill="#22c55e" stroke="#14532d" strokeWidth="1.2" />
          <path d="M12 14C15.5 14 17.5 11.5 17 9C14.5 8.8 12.5 10.8 12 14Z" fill="#16a34a" stroke="#14532d" strokeWidth="1.2" />
          <circle cx="12" cy="6" r="1.6" fill="#a855f7" />
        </>
      );
    case 'garlic':
      return (
        <>
          <path d="M12 4.5C11.5 7 9 9.5 7.5 12.5C6.5 15.5 8.5 19.5 12 19.5C15.5 19.5 17.5 15.5 16.5 12.5C15 9.5 12.5 7 12 4.5Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.3" />
          <path d="M12 6V19M9.5 11.5C9.5 14.5 10.2 17.5 11 19M14.5 11.5C14.5 14.5 13.8 17.5 13 19" stroke="#cbd5e1" strokeWidth="1" strokeLinecap="round" />
        </>
      );
    case 'sweet_corn':
      return (
        <>
          <ellipse cx="12" cy="11.5" rx="3.4" ry="6.2" fill="#facc15" stroke="#a16207" strokeWidth="1.2" />
          <path d="M7.5 11C7.5 16 9.5 19.5 12 20C14.5 19.5 16.5 16 16.5 11C14.8 14 13.5 15.5 12 16C10.5 15.5 9.2 14 7.5 11Z" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" />
        </>
      );
    case 'sweet_potato':
      return (
        <>
          <path d="M5.5 14.5C7.5 9.5 13.5 7.5 18.5 9.5C17.5 14.5 12.5 17.5 6.5 16.5C5.8 16 5.3 15.2 5.5 14.5Z" fill="#a855f7" stroke="#6b21a8" strokeWidth="1.3" />
          <ellipse cx="12" cy="12.5" rx="3" ry="1.8" transform="rotate(-18 12 12.5)" fill="#fbbf24" opacity="0.7" />
        </>
      );
    case 'strawberry':
      return (
        <>
          <path d="M9 7.5L12 5L15 7.5" fill="#22c55e" stroke="#15803d" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M7 9.5C7 7.5 17 7.5 17 9.5C17 14 14 19 12 19.5C10 19 7 14 7 9.5Z" fill="#ef4444" stroke="#991b1b" strokeWidth="1.3" />
          <circle cx="10.2" cy="11.5" r="0.7" fill="#fef08a" />
          <circle cx="13.8" cy="11.5" r="0.7" fill="#fef08a" />
          <circle cx="12" cy="14.5" r="0.7" fill="#fef08a" />
        </>
      );
    case 'luffa':
      return (
        <>
          <path d="M12 4.5V6.5" stroke="#15803d" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="9" y="6.5" width="6" height="13" rx="3" fill="#4ade80" stroke="#15803d" strokeWidth="1.3" />
          <path d="M11 8V18M13 8V18" stroke="#166534" strokeWidth="0.9" opacity="0.6" />
        </>
      );
    case 'pumpkin':
      return (
        <>
          <path d="M12 5V7.5" stroke="#15803d" strokeWidth="1.7" strokeLinecap="round" />
          <ellipse cx="12" cy="13.5" rx="7" ry="5.5" fill="#f97316" stroke="#9a3412" strokeWidth="1.3" />
          <ellipse cx="12" cy="13.5" rx="3.2" ry="5.5" fill="#fb923c" stroke="#9a3412" strokeWidth="1.1" />
        </>
      );
    case 'passion_fruit':
      return (
        <>
          <path d="M12 4.5V6.8" stroke="#15803d" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="12" cy="13" r="6.2" fill="#7e22ce" stroke="#4c1d95" strokeWidth="1.3" />
          <circle cx="12" cy="13" r="3.4" fill="#facc15" opacity="0.85" />
          <circle cx="11.2" cy="12.2" r="0.7" fill="#451a03" />
          <circle cx="13" cy="13.5" r="0.7" fill="#451a03" />
        </>
      );
    case 'water_lily':
      return (
        <>
          <path d="M12 19V11" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M12 12C9 9.5 9.5 5.5 12 4.5C14.5 5.5 15 9.5 12 12Z" fill="#f43f5e" stroke="#9f1239" strokeWidth="1.2" />
          <path d="M11.5 12C8 11 6.5 8 8 6C10 7 11 9.5 11.5 12Z" fill="#fb7185" stroke="#9f1239" strokeWidth="1.1" />
          <path d="M12.5 12C16 11 17.5 8 16 6C14 7 13 9.5 12.5 12Z" fill="#fb7185" stroke="#9f1239" strokeWidth="1.1" />
        </>
      );
    case 'water_chestnut':
      return (
        <>
          <path d="M5.5 12.5L8.5 10.5C10.5 9 13.5 9 15.5 10.5L18.5 12.5L15 16.5C13.2 18 10.8 18 9 16.5Z" fill="#7f1d1d" stroke="#450a0a" strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx="12" cy="13.5" r="2.2" fill="#fef3c7" opacity="0.85" />
        </>
      );
    case 'glutinous_rice':
      return (
        <>
          <path d="M12 20V7M12 9L9 6.5M12 11.5L15 9M12 14L9 11.5" stroke="#ca8a04" strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx="8.5" cy="6" rx="1.2" ry="2" transform="rotate(-35 8.5 6)" fill="#fde047" />
          <ellipse cx="15.5" cy="8.5" rx="1.2" ry="2" transform="rotate(35 15.5 8.5)" fill="#fde047" />
          <ellipse cx="8.5" cy="11" rx="1.2" ry="2" transform="rotate(-35 8.5 11)" fill="#facc15" />
        </>
      );
    case 'longan':
      return (
        <>
          <path d="M12 5V8.5M12 8.5L9 11M12 8.5L15 11" stroke="#78350f" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="9" cy="13.5" r="3.4" fill="#d97706" stroke="#78350f" strokeWidth="1.2" />
          <circle cx="15" cy="13.5" r="3.4" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
          <circle cx="12" cy="17" r="3.2" fill="#b45309" stroke="#78350f" strokeWidth="1.2" />
        </>
      );
    case 'star_apple':
      return (
        <>
          <path d="M12 4.5V6.5" stroke="#15803d" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="12" cy="13" r="6.4" fill="#9333ea" stroke="#581c87" strokeWidth="1.3" />
          <circle cx="12" cy="13" r="3.2" fill="#f3e8ff" opacity="0.75" />
        </>
      );
    case 'mangosteen':
      return (
        <>
          <path d="M9.5 7.5L12 5L14.5 7.5" fill="#22c55e" stroke="#14532d" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="12" cy="13.5" r="6.2" fill="#581c87" stroke="#3b0764" strokeWidth="1.4" />
          <circle cx="12" cy="13.5" r="2.6" fill="#fef2f2" opacity="0.85" />
        </>
      );
    case 'rosemary':
      return (
        <>
          <path d="M12 20V5M12 16L7.5 13M12 16L16.5 13M12 12L8 9M12 12L16 9M12 8L9 5.5M12 8L15 5.5" stroke="#15803d" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'thyme':
      return (
        <>
          <path d="M12 20V6" stroke="#166534" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="9" cy="14" r="1.5" fill="#4ade80" />
          <circle cx="15" cy="14" r="1.5" fill="#4ade80" />
          <circle cx="9.2" cy="10" r="1.4" fill="#22c55e" />
          <circle cx="14.8" cy="10" r="1.4" fill="#22c55e" />
          <circle cx="12" cy="6.2" r="1.5" fill="#c084fc" />
        </>
      );
    case 'parsley':
      return (
        <>
          <path d="M12 20V11M12 14L8.5 10.5M12 14L15.5 10.5" stroke="#15803d" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M8 9.5C6 8 7.5 5 10 6.5C11 4.5 13 4.5 14 6.5C16.5 5 18 8 16 9.5C15 11.5 9 11.5 8 9.5Z" fill="#22c55e" stroke="#14532d" strokeWidth="1.2" />
        </>
      );
    case 'spinach':
      return (
        <>
          <path d="M12 20V12" stroke="#16a34a" strokeWidth="1.6" strokeLinecap="round" />
          <ellipse cx="9.5" cy="11" rx="3.4" ry="5" transform="rotate(-18 9.5 11)" fill="#16a34a" stroke="#14532d" strokeWidth="1.2" />
          <ellipse cx="14.5" cy="11" rx="3.4" ry="5" transform="rotate(18 14.5 11)" fill="#22c55e" stroke="#14532d" strokeWidth="1.2" />
        </>
      );
    case 'broccoli':
      return (
        <>
          <path d="M10.5 13V19.5H13.5V13" fill="#86efac" stroke="#15803d" strokeWidth="1.2" />
          <circle cx="8.5" cy="10.5" r="3.2" fill="#16a34a" stroke="#14532d" strokeWidth="1.2" />
          <circle cx="15.5" cy="10.5" r="3.2" fill="#16a34a" stroke="#14532d" strokeWidth="1.2" />
          <circle cx="12" cy="8" r="3.6" fill="#22c55e" stroke="#14532d" strokeWidth="1.2" />
        </>
      );
    case 'beetroot':
      return (
        <>
          <path d="M12 7.5L9.5 4.5M12 7.5V4M12 7.5L14.5 4.5" stroke="#16a34a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M7.5 12.5C7.5 9.5 9.5 7.5 12 7.5C14.5 7.5 16.5 9.5 16.5 12.5C16.5 15.5 13.5 18.5 12 20C10.5 18.5 7.5 15.5 7.5 12.5Z" fill="#9f1239" stroke="#4c0519" strokeWidth="1.3" />
        </>
      );
    case 'baby_potato':
      return (
        <>
          <ellipse cx="9.5" cy="13.5" rx="4" ry="3.2" fill="#d97706" stroke="#78350f" strokeWidth="1.2" />
          <ellipse cx="15" cy="11.5" rx="3.8" ry="3" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
          <circle cx="8.5" cy="13" r="0.6" fill="#78350f" />
          <circle cx="15.5" cy="11" r="0.6" fill="#78350f" />
        </>
      );
    case 'asparagus':
      return (
        <>
          <path d="M8.5 20V8.5L9.5 6L10.5 8.5V20M12 20V6.5L13 4L14 6.5V20M15.5 20V9.5L16.5 7L17.5 9.5V20" stroke="#15803d" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'zucchini':
      return (
        <>
          <path d="M12 4.5V6.5" stroke="#166534" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="8.8" y="6.5" width="6.4" height="13" rx="3.2" fill="#15803d" stroke="#052e16" strokeWidth="1.3" />
          <path d="M11 8.5V17.5" stroke="#4ade80" strokeWidth="1" opacity="0.6" strokeLinecap="round" />
        </>
      );
    case 'wine_grape':
      return (
        <>
          <path d="M12 4.5V7.5" stroke="#15803d" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="9.5" cy="10" r="2.2" fill="#6b21a8" stroke="#3b0764" strokeWidth="1" />
          <circle cx="14.5" cy="10" r="2.2" fill="#7e22ce" stroke="#3b0764" strokeWidth="1" />
          <circle cx="12" cy="13" r="2.2" fill="#581c87" stroke="#3b0764" strokeWidth="1" />
          <circle cx="9.5" cy="14.5" r="2" fill="#7e22ce" stroke="#3b0764" strokeWidth="1" />
          <circle cx="14.5" cy="14.5" r="2" fill="#6b21a8" stroke="#3b0764" strokeWidth="1" />
          <circle cx="12" cy="17.5" r="2" fill="#581c87" stroke="#3b0764" strokeWidth="1" />
        </>
      );
    case 'watercress':
      return (
        <>
          <path d="M12 20V11M12 15L8 12M12 13L16 10" stroke="#16a34a" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="10.5" r="2.2" fill="#4ade80" stroke="#15803d" strokeWidth="1.1" />
          <circle cx="12" cy="8.5" r="2.4" fill="#22c55e" stroke="#15803d" strokeWidth="1.1" />
          <circle cx="16" cy="9" r="2.2" fill="#4ade80" stroke="#15803d" strokeWidth="1.1" />
        </>
      );
    case 'lemon':
      return (
        <>
          <path d="M12 5.5C14 4.5 16 5 16.5 6.5C14.5 7 13 6.5 12 5.5Z" fill="#22c55e" stroke="#15803d" strokeWidth="1.1" />
          <ellipse cx="12" cy="13" rx="6.8" ry="5" fill="#fde047" stroke="#ca8a04" strokeWidth="1.3" />
          <circle cx="10" cy="11.5" r="1.2" fill="#fef9c3" opacity="0.7" />
        </>
      );
    default:
      return (
        <>
          <path d="M12 20V11" stroke="#16a34a" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M12 12C8 12 6 9 6.5 6.5C9.5 6.5 11.5 8.5 12 12Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.3" />
          <path d="M12 14C16 14 18 11 17.5 8.5C14.5 8.5 12.5 10.5 12 14Z" fill="#22c55e" stroke="#15803d" strokeWidth="1.3" />
        </>
      );
  }
}

/**
 * @brief Validates and normalizes an external HTTPS or root-relative crop icon URL (e.g. Cloudflare R2 public URL).
 * @param url Raw URL stored in D1 garden_crops.icon_url.
 * @return Safe URL string when valid, or null when missing/unsafe.
 */
export function toSafeIconUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  return null;
}

/**
 * @brief Sanitizes inline SVG markup and converts it into a safe UTF-8 SVG data URI.
 * @param svgMarkup Raw `<svg>...</svg>` markup stored in D1 garden_crops.icon_svg.
 * @return Encoded `data:image/svg+xml;charset=utf-8,...` URI or null if markup is invalid.
 */
export function toSafeSvgDataUri(svgMarkup?: string | null): string | null {
  if (!svgMarkup) return null;
  const trimmed = svgMarkup.trim();
  if (!trimmed.toLowerCase().includes('<svg') || !trimmed.toLowerCase().includes('</svg>')) {
    return null;
  }

  let sanitized = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');

  if (!/\bxmlns\s*=/.test(sanitized)) {
    sanitized = sanitized.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized)}`;
}

/**
 * @brief Converts a crop ID into a compact 3-character uppercase ASCII badge tag for Stealth Mode.
 * @param cropId Internal crop identifier (e.g. `'tomato'`, `'water_spinach'`).
 * @return Bracketed ASCII tag such as `'[TOM]'` or `'[WSP]'`.
 */
export function buildCropAsciiTag(cropId: string): string {
  const parts = cropId
    .trim()
    .split(/[_\-\s]+/)
    .filter(Boolean);
  if (parts.length >= 3) {
    return `[${parts.slice(0, 3).map((p) => p[0]!).join('').toUpperCase()}]`;
  }
  if (parts.length === 2) {
    return `[${(parts[0]![0]! + parts[1]!.slice(0, 2)).toUpperCase()}]`;
  }
  const compact = (parts[0] ?? 'CRP').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `[${(compact || 'CRP').slice(0, 3)}]`;
}

/**
 * @brief Displays a crisp custom SVG badge icon for a specific Garden crop, preferring DB R2 URL or DB SVG markup before falling back to built-in SVG art.
 * @param props Crop ID, optional D1 inline SVG markup, optional R2/HTTPS icon URL, zone tint, size ('sm' | 'md'), and tooltip title.
 * @return Styled icon badge element wrapping the crop's icon (or pure ASCII tag in Stealth Mode).
 */
export function CropIcon({
  cropId,
  iconSvg,
  iconUrl,
  zone,
  size = 'sm',
  title,
}: {
  cropId: string;
  iconSvg?: string;
  iconUrl?: string;
  zone?: PlotZone;
  size?: 'sm' | 'md';
  title?: string;
}) {
  const { isStealth } = useUiMode();
  const boxSize = size === 'md' ? 'h-7 w-7' : 'h-5 w-5';
  const svgSize = size === 'md' ? 'h-5 w-5' : 'h-3.5 w-3.5';
  const resolvedSrc = toSafeIconUrl(iconUrl) ?? toSafeSvgDataUri(iconSvg);

  if (isStealth) {
    return (
      <span
        title={title}
        aria-label={title ?? cropId}
        className={`inline-flex shrink-0 items-center justify-center rounded-sm border px-1 font-mono leading-none ${
          size === 'md' ? 'h-7 min-w-9 text-[10px]' : 'h-5 min-w-8 text-[9px]'
        } ${resolveZoneBadgeClass(zone)}`}
      >
        {buildCropAsciiTag(cropId)}
      </span>
    );
  }

  return (
    <span
      title={title}
      aria-label={title ?? cropId}
      className={`inline-flex shrink-0 items-center justify-center rounded-sm border ${boxSize} ${resolveZoneBadgeClass(zone)}`}
    >
      {resolvedSrc ? (
        <img src={resolvedSrc} alt={title ?? cropId} className={svgSize} draggable={false} />
      ) : (
        <svg viewBox="0 0 24 24" className={svgSize} fill="none">
          {renderCropSvgArtwork(cropId)}
        </svg>
      )}
    </span>
  );
}
