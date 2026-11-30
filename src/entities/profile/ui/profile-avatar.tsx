import { useQuery } from '@tanstack/react-query'
import { Avatar } from '@/shared/ui/surfaces'
import { avatarKey, downloadAvatar } from '../api/avatar'

export function ProfileAvatar({
  owner,
  path,
  name,
  className,
}: {
  owner?: string
  path?: string | null
  name?: string | null
  className?: string
}) {
  const avatar = useQuery({
    queryKey: avatarKey(owner ?? '', path ?? null),
    queryFn: ({ signal }) => downloadAvatar(path!, signal),
    enabled: Boolean(owner && path?.startsWith(owner + '/')),
    staleTime: Infinity,
  })
  return <Avatar name={name} className={className} image={avatar.data} />
}
