import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { AssistantView } from '@/widgets/assistant'
import { readUuid } from '@/shared/lib/data-validation'
import { routes } from '@/shared/config/routes'
import { EmptyState } from '@/shared/ui/states'

export default function ChatPage() {
  const { t: releaseT } = useTranslation('releaseUi')
  const { chatId } = useParams()
  if (!readUuid(chatId))
    return (
      <EmptyState
        icon="history"
        title={releaseT("missingChat")}
        description={releaseT("openChat")}
        action={
          <Link
            className="text-accent-foreground underline"
            to={routes.assistant}
          >{releaseT("goChat")}</Link>
        }
      />
    )
  return <AssistantView />
}
