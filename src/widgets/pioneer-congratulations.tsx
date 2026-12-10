import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  acknowledgePioneer,
  PioneerBadge,
  pioneerCongratulationsQuery,
} from '@/entities/achievement'
import { Button } from '@/shared/ui/button'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export function PioneerCongratulations({ owner }: { owner: string }) {
  const { t } = useTranslation('achievements')
  const client = useQueryClient()
  const options = pioneerCongratulationsQuery(owner)
  const query = useQuery(options)
  const acknowledge = useMutation({
    mutationFn: acknowledgePioneer,
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: options.queryKey })
      client.setQueryData(options.queryKey, null)
    },
  })
  const award = query.isError ? null : query.data
  function dismiss() {
    if (!acknowledge.isPending) acknowledge.mutate()
  }
  return (
    <MotionDialog
      open={Boolean(award)}
      onDismiss={dismiss}
      aria-labelledby="pioneer-congratulations-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-border bg-surface p-6 text-center text-foreground shadow-lg backdrop:bg-black/45"
    >
      {award && (
        <div className="flex flex-col items-center gap-3">
          <PioneerBadge recent />
          <h2
            id="pioneer-congratulations-title"
            className="text-h3 font-semibold"
          >
            {t('congratulations')}
          </h2>
          <p className="font-semibold">
            Poly Pioneer ·{' '}
            {t('numbered', {
              serial: String(award.serial).padStart(3, '0'),
              capacity: 100,
            })}
          </p>
          <p className="text-sm">{t('pioneerWelcome')}</p>
          {acknowledge.isError && (
            <p role="alert" className="text-destructive">
              {t('celebrationError')}
            </p>
          )}
          <Button autoFocus loading={acknowledge.isPending} onClick={dismiss}>
            {t('dismissCelebration')}
          </Button>
        </div>
      )}
    </MotionDialog>
  )
}
