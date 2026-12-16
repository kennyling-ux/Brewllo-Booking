import { notFound } from 'next/navigation'
import { BookingStep } from '../flow'
import { STEPS, type Step } from '../steps'

export default async function StepPage({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params
  if (!STEPS.includes(step as Step)) notFound()
  return <BookingStep step={step as Step} />
}
