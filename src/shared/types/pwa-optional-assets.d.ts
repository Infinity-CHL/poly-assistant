// The PWA plugin references this optional peer even when generation is disabled.
// This project supplies its own static icons, so the generator API is unavailable.
declare module '@vite-pwa/assets-generator/api' {
  export type ImageAssetsInstructions = never
  export type IconAsset<Link> = Extract<Link, never>
  export type FaviconLink = never
  export type HtmlLink = never
  export type AppleSplashScreenLink = never
  export type HtmlLinkPreset = never
}

declare module '@vite-pwa/assets-generator/config' {
  export type BuiltInPreset = never
  export type Preset = never
}
