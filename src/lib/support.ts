/** Returns the public support address, or null when it is unset or is not one plain email address. */
export function supportEmail(value: string | undefined): string | null {
  const email = value?.trim() ?? "";
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email) ? email : null;
}
