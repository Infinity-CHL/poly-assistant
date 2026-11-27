import { useParams } from 'react-router'
import { PageHeading } from '@/shared/ui/page-heading'

export default function ChatPage() {
  const { chatId } = useParams<'chatId'>()

  return (
    <PageHeading title="Диалог">
      <p>Диалог {chatId}. История сообщений пока недоступна.</p>
    </PageHeading>
  )
}
