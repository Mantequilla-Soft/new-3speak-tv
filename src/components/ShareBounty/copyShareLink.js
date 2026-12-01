import { toastIn } from '../../utils/toast';
import { t } from '../../i18n';
import { rememberShareJoined } from '../../lib/shareJoined';

// Share & earn talks about money, so its toasts are headed "Wallet".
const toast = toastIn('Wallet');

/** Copy a personal share link, or show it to copy by hand when the clipboard says no. */
export async function copyShareLink(link) {
  // Copying your link joins that pool: the Home card leaves it out from now on.
  rememberShareJoined(link);
  try {
    await navigator.clipboard.writeText(link);
    toast.success(t('shareEarn.copied'));
    return true;
  } catch {
    window.prompt(t('shareEarn.list.copy'), link);
    return false;
  }
}
