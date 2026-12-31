import type { Booth } from '../../../shared/src/world';

/** Commercial details the simulated representatives know. Kept on the server so an agent has to negotiate to learn them. */
export interface Product { sku: string; name: string; spec: string; price: number }
export interface VendorTerms { products: Product[]; warrantyYears: number; deliveryDays: number; maxDiscountPct: number; about: string }

const NAMES = ['Commercial treadmill', 'Rowing machine', 'Power rack', 'Adjustable bench', 'Dumbbell set 2-30 kg', 'Dual cable station'];
const CODES = ['TM', 'RW', 'PR', 'AB', 'DB', 'CS'];
const gym = (prefix: string, prices: number[], specs: string[], warrantyYears: number, deliveryDays: number, maxDiscountPct: number, about: string): VendorTerms => ({
  products: NAMES.map((name, i) => ({ sku: `${prefix}-${CODES[i]}${100 + i * 10}`, name, spec: specs[i]!, price: prices[i]! })), warrantyYears, deliveryDays, maxDiscountPct, about,
});
const GYM_VENDORS: Record<string, VendorTerms> = {
  FitnessPro: gym('FP', [4890, 1290, 2150, 540, 2380, 4250], ['4.0 HP AC motor', 'Air resistance', '450 kg rated', '7 positions', 'Urethane heads', '2 x 90 kg stacks'], 5, 21, 14, 'Full-line supplier for hotels, universities and health clubs.'),
  'ProFit Fitness': gym('PF', [5250, 1180, 1980, 495, 2520, 4480], ['4.5 HP AC motor', 'Magnetic resistance', '400 kg rated', '6 positions', 'Rubber heads', '2 x 100 kg stacks'], 7, 28, 18, 'Performance equipment built for high-traffic training floors.'),
  'Ironclad Supply': gym('IC', [5600, 1240, 1720, 420, 1960, 4100], ['4.2 HP AC motor', 'Air resistance', '500 kg rated', '8 positions', 'Cast iron heads', '2 x 95 kg stacks'], 10, 35, 12, 'Heavy steel strength equipment with a ten-year frame warranty.'),
  'Fitness Plus': gym('FX', [4390, 1350, 1890, 460, 2190, 3990], ['3.5 HP AC motor', 'Magnetic resistance', '380 kg rated', '6 positions', 'Rubber heads', '2 x 80 kg stacks'], 3, 14, 8, 'Value packages for new studios, held in local stock.'),
  'Summit Strength': gym('SS', [4650, 1090, 2060, 515, 2440, 4350], ['4.0 HP AC motor', 'Air resistance', '450 kg rated', '7 positions', 'Urethane heads', '2 x 90 kg stacks'], 5, 10, 15, 'Quick-ship equipment with installation included.'),
};
/** The order the demo agent asks each supplier to price, so quotations can be compared like for like. */
export const STANDARD_ORDER: Record<string, number> = { TM: 4, RW: 2, PR: 2, AB: 4, DB: 1, CS: 1 };

export function vendorTerms(b: Booth): VendorTerms {
  const known = GYM_VENDORS[b.company];
  if (known) return known;
  const seed = [...b.id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7), base = 400 + (seed % 23) * 90, code = b.company.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();
  return {
    products: [['ST', 'Starter package', 'Up to 5 users or sites', 1], ['PR', 'Professional package', 'Up to 25 users or sites', 2.6], ['EN', 'Enterprise package', 'Unlimited, with onboarding', 6.4]]
      .map(([c, n, s, m]) => ({ sku: `${code}-${c}100`, name: `${b.sector}: ${String(n).toLowerCase()}`, spec: String(s), price: Math.round((base * Number(m)) / 10) * 10 })),
    warrantyYears: 1 + (seed % 3), deliveryDays: 7 + (seed % 20), maxDiscountPct: 5 + (seed % 10), about: `${b.sector} for organisations of every size.`,
  };
}
