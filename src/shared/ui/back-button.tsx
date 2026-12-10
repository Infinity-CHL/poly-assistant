import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useLocation,
  useNavigate,
  useNavigationType,
  type To,
} from 'react-router'
import { IconButton } from './button'
import { Icon } from './icon'

export function BackButton({ fallback }: { fallback?: To }) {
  const { t } = useTranslation()
  const { key } = useLocation()
  const navigation = useNavigationType()
  const navigate = useNavigate()
  const lastKey = useRef(key)
  const leaving = useRef<string>(null)
  const internalEntries = useRef(new Set<string>())

  useLayoutEffect(() => {
    if (lastKey.current === key) return
    // Track only entries reached while the authenticated layout stays mounted.
    if (
      navigation === 'PUSH' ||
      (navigation === 'REPLACE' &&
        internalEntries.current.delete(lastKey.current))
    )
      internalEntries.current.add(key)
    lastKey.current = key
    leaving.current = null
  }, [key, navigation])

  if (!fallback) return null

  return (
    <IconButton
      aria-label={t('back')}
      title={t('back')}
      onClick={() => {
        if (leaving.current === key) return
        leaving.current = key
        if (internalEntries.current.has(key)) void navigate(-1)
        else void navigate(fallback, { replace: true })
      }}
    >
      <Icon name="left" />
    </IconButton>
  )
}
