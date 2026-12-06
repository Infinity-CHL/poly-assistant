import { useQuery } from '@tanstack/react-query'
import { profileBadgeQuery, pioneerEdition } from './api'
import { PioneerBadge } from './pioneer-badge'

export function ProfileBadge({ owner }: { owner?: string }) {
  const query = useQuery(profileBadgeQuery(owner ?? ''))
  if (!owner || query.isError || query.data?.edition_id !== pioneerEdition)
    return null
  return (
    <span
      className="ms-1 whitespace-nowrap"
      role="img"
      aria-label={
        'Poly Pioneer № ' + String(query.data.serial).padStart(3, '0')
      }
      title={'Poly Pioneer № ' + String(query.data.serial).padStart(3, '0')}
    >
      <PioneerBadge inline />
    </span>
  )
}
