/**
 * Where the landing page sends people. Fill in `ios` and `android` with the store links when the apps are live:
 * the buttons switch from "Coming soon" to real download links on their own.
 */
export const LINKS = {
  /**
   * Open the web preview, starting with onboarding and continuing to the dashboard.
   */
  app: (import.meta.env.VITE_WEB_APP_URL as string | undefined) || '/app',
  ios: null as string | null,
  android: null as string | null,
}

/** Links that leave this site open in a new tab. */
export const appLinkProps = /^https?:\/\//.test(LINKS.app) ? ({ target: '_blank', rel: 'noopener noreferrer' } as const) : {}
