// The app icon artwork: a "B" on the warm night palette (used by favicon and admin icons).
export function BrandMark({ size }: { size: number }) {
  return (
    <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg, #2b1f17, #14100d)', color: '#e9a75f', fontSize: size * 0.62, fontWeight: 700, letterSpacing: -size * 0.02 }}>
      B
    </div>
  )
}
