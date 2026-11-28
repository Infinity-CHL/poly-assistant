import { createContext, useContext } from 'react'
import type { useChat } from './use-chat'

export const assistantChatContext = createContext<ReturnType<
  typeof useChat
> | null>(null)

export function useAssistantChat() {
  const chat = useContext(assistantChatContext)
  if (!chat) throw new Error('AssistantChatProvider отсутствует')
  return chat
}
