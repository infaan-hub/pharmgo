/** Session-ended explanations worth surfacing on the sign-in page. */
export function getSessionEndedDetail(message: string): string | undefined {
  const lower = message.toLowerCase();
  if (
    lower.includes("subscription") ||
    lower.includes("locked") ||
    lower.includes("disabled") ||
    lower.includes("role has changed")
  ) {
    return message;
  }
  return undefined;
}
