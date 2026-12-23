import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { FOOD_BARCODES, type FoundProduct } from '../lib/barcode'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'

type Step = 'idle' | 'camera' | 'looking' | 'notFound' | 'noCamera' | 'failed'

/** The BarcodeDetector API (Chrome on Android); not in TypeScript's DOM types yet. */
type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type DetectorClass = new (options: { formats: string[] }) => Detector

/**
 * Scan a packaged food's barcode with the camera, live: frames are read in the phone's memory and
 * never saved. The number goes to the product database (Open Food Facts), which gives the name,
 * size and kind of food; the form is filled in and the person checks it before saving.
 */
export function BarcodeScan({ onStart, onFound }: { onStart: () => void; onFound: (product: FoundProduct) => void }) {
  const { t } = useTranslation()
  const { products } = useServices()
  const language = useMyHousehold().household.language
  const [step, setStep] = useState<Step>('idle')
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  // The lookup outlives the camera step (it sets the next step itself), so it checks that the
  // component is still on screen rather than that the step is unchanged.
  const mounted = useRef(true)

  const stopCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopCamera()
    }
  }, [])

  useEffect(() => {
    if (step !== 'camera') return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const Barcode = (window as unknown as { BarcodeDetector: DetectorClass }).BarcodeDetector
    const detector = new Barcode({ formats: FOOD_BARCODES })
    const look = async () => {
      if (!live) return
      const v = video.current
      const codes = v && v.readyState >= 2 ? await detector.detect(v).catch(() => []) : []
      const code = codes.find((c) => /^\d{8,14}$/.test(c.rawValue))?.rawValue
      if (!live) return
      if (!code) {
        timer = setTimeout(() => void look(), 250)
        return
      }
      stopCamera()
      setStep('looking')
      try {
        const product = await products.find(code, language)
        if (!mounted.current) return
        if (product) {
          onFound(product)
          setStep('idle')
        } else setStep('notFound')
      } catch {
        if (mounted.current) setStep('failed')
      }
    }
    void look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [step, products, language, onFound])

  async function start() {
    onStart()
    try {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      // Left the screen while the permission prompt was open: turn the camera straight off.
      if (!mounted.current) {
        camera.getTracks().forEach((track) => track.stop())
        return
      }
      stream.current = camera
      setStep('camera')
      // The video element appears with this step; attach the camera once it is there.
      requestAnimationFrame(() => {
        if (video.current && stream.current) {
          video.current.srcObject = stream.current
          void video.current.play().catch(() => {})
        }
      })
    } catch {
      if (mounted.current) setStep('noCamera')
    }
  }

  function cancel() {
    stopCamera()
    setStep('idle')
  }

  if (step === 'camera') {
    return (
      <section aria-labelledby="barcode-title" className="flex flex-col gap-3 rounded-card bg-card p-3">
        <h2 id="barcode-title" className="font-medium">
          {t('barcode.point')}
        </h2>
        <video ref={video} muted playsInline aria-label={t('barcode.camera')} className="aspect-video w-full rounded-card bg-bg object-cover" />
        <Button variant="secondary" onClick={cancel}>
          {t('common.cancel')}
        </Button>
      </section>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" onClick={() => void start()} busy={step === 'looking'}>
        {t(step === 'looking' ? 'barcode.looking' : 'barcode.scan')}
      </Button>
      {(step === 'notFound' || step === 'noCamera' || step === 'failed') && (
        <p role="status" className="text-sm text-muted">
          {t(`barcode.${step}`)}
        </p>
      )}
    </div>
  )
}
