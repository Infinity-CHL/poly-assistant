import { useEffect, useState } from 'react'
import { useLocalRive } from './rive-adapter.mjs'
import { RuntimeLoader } from '@rive-app/canvas'
import wasm from '@rive-app/canvas/rive.wasm?url'
import fallbackWasm from '@rive-app/canvas/rive_fallback.wasm?url'

RuntimeLoader.setWasmUrl(wasm)
RuntimeLoader.setWasmFallbackUrl(fallbackWasm)

export default function RivePreview({ buffer, autoplay }: { buffer: ArrayBuffer; autoplay: boolean }) {
  const [failed, setFailed] = useState(false)
  const { rive, RiveComponent } = useLocalRive({ buffer, autoplay: false, onLoadError: () => setFailed(true) })
  useEffect(() => {
    if (autoplay) rive?.play()
    else rive?.pause()
  }, [rive, autoplay])
  return <>
    <RiveComponent className="rive-stage" />
    <p role="status">{failed ? 'Не удалось прочитать .riv.' : rive ? 'Файл открыт в Rive Runtime.' : 'Загружаю риг…'}</p>
  </>
}
