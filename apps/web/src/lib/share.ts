/**
 * Opens the phone's share sheet, or copies the text when sharing isn't available or refused.
 * 'cancelled': the person closed the share sheet. 'failed': neither worked.
 */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  // The Android app's WebView has no navigator.share: the app opens the share sheet itself.
  const android = (window as { KitchenAndroid?: { share?: (title: string, text: string) => void } }).KitchenAndroid
  if (typeof android?.share === 'function') {
    try {
      android.share(title, text)
      return 'shared'
    } catch {
      // Fall through to the clipboard.
    }
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    if (!navigator.clipboard) return 'failed'
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
