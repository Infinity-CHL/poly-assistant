import { Link, useParams } from 'react-router'
import { AssistantView } from '@/widgets/assistant'
import { readUuid } from '@/shared/lib/data-validation'
import { routes } from '@/shared/config/routes'
import { EmptyState } from '@/shared/ui/states'

export default function ChatPage() {
  const { chatId } = useParams()
  if (!readUuid(chatId))
    return (
      <EmptyState
        icon="history"
        title="Некорректная ссылка на диалог"
        description="Откройте диалог из списка."
        action={
          <Link
            className="text-accent-foreground underline"
            to={routes.assistant}
          >
            К диалогам
          </Link>
        }
      />
    )
  return <AssistantView />
}
