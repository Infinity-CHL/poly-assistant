declare const __OAUTH_DEPLOYMENT__: string
declare const __OAUTH_ACCEPTED__: boolean

interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}

interface ImportMetaEnv {
  readonly VITE_ASSISTANT_API_URL?: string
  readonly VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED?: string
  readonly VITE_PIONEER_ENABLED?: string
  readonly VITE_STAFF_CONSOLE_ENABLED?: string
  readonly VITE_GROUP_DRAFTS_ENABLED?: string
  readonly VITE_PRODUCT_MEASUREMENT_ENABLED?: string
  readonly VITE_PRODUCT_FEEDBACK_ENABLED?: string
  readonly VITE_WEB_PUSH_ENABLED?: string
  readonly VITE_GUEST_DEMO_ENABLED?: string
  readonly VITE_WEB_PUSH_PUBLIC_KEY?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
  readonly VITE_GOOGLE_OAUTH_ENABLED?: string
  readonly VITE_GOOGLE_MANUAL_LINKING_ENABLED?: string
  readonly VITE_GOOGLE_PREVIEW_ORIGIN?: string
}

// Workbox references this worker event in its declarations. The SPA uses the DOM library.
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void
}
