export type BannerKind = 'announcement' | 'rates' | 'social' | 'birthday' | 'custom'

export interface RateChange {
  company: string
  category: string
  percentage: number
}

export interface Banner {
  slot: number
  kind: BannerKind
  title: string
  subtitle: string
  body: string
  imageUrl: string
  ctaLabel: string
  ctaLink: string
  shareText: string
  bgColor: string
  isActive: boolean
  updatedAt?: string | null
  rates?: { updatedAt: string; changes: RateChange[] } | null
}

export type BannerForm = Pick<
  Banner,
  'title' | 'subtitle' | 'body' | 'imageUrl' | 'ctaLabel' | 'ctaLink' | 'shareText' | 'bgColor' | 'isActive'
>

export const SLOT_LABELS: Record<number, string> = {
  1: 'Slide 1 · General announcement',
  2: 'Slide 2 · Rate calculator update',
  3: 'Slide 3 · Social media post',
  4: 'Slide 4 · Birthday post',
}

export const SWATCHES = ['#002FA7', '#059669', '#7C3AED', '#D97706', '#E11D48', '#0F172A']

/** Same format the API uses when it auto-fills the rates slide body. */
export function autoRatesBody(changes: RateChange[]) {
  return changes.map((c) => `${c.company} · ${c.category}: ${c.percentage}%`).join('\n')
}

export function toForm(b: Banner): BannerForm {
  // The API fills an empty rates body with the auto text; keep the form empty so saving doesn't freeze it.
  const body =
    b.kind === 'rates' && b.rates?.changes?.length && b.body === autoRatesBody(b.rates.changes) ? '' : b.body || ''
  return {
    title: b.title || '',
    subtitle: b.subtitle || '',
    body,
    imageUrl: b.imageUrl || '',
    ctaLabel: b.ctaLabel || '',
    ctaLink: b.ctaLink || '',
    shareText: b.shareText || '',
    bgColor: b.bgColor || '#002FA7',
    isActive: b.isActive !== false,
  }
}
