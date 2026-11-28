import type { ReactNode } from 'react'
import { assistantChatContext } from './chat-context'
import { useChat } from './use-chat'

export function AssistantChatProvider({
  ownerId,
  accessToken,
  children,
}: {
  ownerId: string
  accessToken: string | undefined
  children: ReactNode
}) {
  return (
    <assistantChatContext.Provider value={useChat(ownerId, accessToken)}>
      {children}
    </assistantChatContext.Provider>
  )
}
