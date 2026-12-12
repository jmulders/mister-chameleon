/**
 * On a phone the AI launcher steps aside while you scroll down and comes back
 * when you scroll up. Larger screens, and the top of the page, keep it.
 */
export function nextLauncherHidden(prevY: number, y: number, hidden: boolean, phone: boolean): boolean {
  if (!phone || y < 80) return false;
  if (y - prevY > 8) return true;
  if (prevY - y > 8) return false;
  return hidden;
}
