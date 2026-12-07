import { ref } from 'vue'

/** localStorage key of the visitor's analytics choice ('accepted' | 'rejected') */
export const CONSENT_KEY = 'mailtester-cookie-consent'

/** Whether the consent banner is visible (shared by the banner and the "Cookie settings" links) */
export const showCookieBanner = ref(false)

/** Re-open the banner so the visitor can change an earlier choice */
export function openCookieSettings(): void {
  showCookieBanner.value = true
}
