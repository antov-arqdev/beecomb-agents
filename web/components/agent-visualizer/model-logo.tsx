// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { modelBrand } from '@/lib/model-brands'
import { MODEL_LOGOS, MODEL_LOGO_VIEWBOX } from '@/lib/model-logos'
import { COLORS } from '@/lib/colors'

/** The model maker's logo on a light tile, as in the honeycomb. */
export function ModelLogo({ model, family, size = 20 }: { model?: string; family?: string; size?: number }) {
  const shapes = MODEL_LOGOS[modelBrand(model, family) ?? (model ? 'ollama' : 'claude')]
  return (
    <span className="shrink-0 inline-flex items-center justify-center rounded" style={{ width: size, height: size, background: COLORS.logoTile }}>
      <svg width={size * 0.7} height={size * 0.7} viewBox={`0 0 ${MODEL_LOGO_VIEWBOX} ${MODEL_LOGO_VIEWBOX}`} aria-hidden>
        {shapes.map((s, i) => (
          <path key={i} d={s.d} fill={s.gradient?.stops[0][1] ?? s.color} fillOpacity={s.opacity} fillRule={s.rule ?? 'evenodd'} />
        ))}
      </svg>
    </span>
  )
}
