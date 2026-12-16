export const STEPS = ['type', 'date', 'size', 'time', 'order', 'details', 'review'] as const
export type Step = (typeof STEPS)[number]
