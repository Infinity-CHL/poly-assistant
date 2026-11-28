import { brand } from '@/shared/config/brand'
import { PolyPersona } from './poly-persona'

export function BrandLogo({ slogan = false }: { slogan?: boolean }) {
  return (
    <span className="inline-flex min-h-11 items-center gap-2">
      <PolyPersona state="greeting" size={42} />
      <span>
        <span className="block text-h2 leading-none font-extrabold tracking-tight">
          {brand.displayName}
        </span>
        {slogan && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {brand.tagline}
          </span>
        )}
      </span>
    </span>
  )
}
