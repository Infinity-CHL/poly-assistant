// Fixed decorative particles: no timers, external assets or interaction.
export function WinterSnow() {
  return (
    <div aria-hidden="true" className="poly-winter-snow" data-winter-snow>
      {Array.from({ length: 12 }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  )
}
