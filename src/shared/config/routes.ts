export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  authCallback: '/auth/callback',
  onboarding: '/onboarding',
  assistant: '/assistant',
  chat: '/assistant/:chatId',
  schedule: '/schedule',
  tasks: '/tasks',
  navigation: '/navigation',
  documents: '/documents',
  notifications: '/notifications',
  profile: '/profile',
  more: '/more',
  settings: '/settings',
  admin: '/admin',
  curator: '/curator',
} as const

export const settingsSections = {
  install: 'installation',
  accessibility: 'accessibility',
  privacy: 'privacy',
  feedback: 'feedback',
  about: 'about',
} as const
