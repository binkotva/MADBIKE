/** Only display names are public. The profile token stays in the player's save. */
export function normalizeNickname(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
  if ([...name].length < 2 || [...name].length > 18) return;
  if (/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u.test(name)) return name;
}

export function defaultNickname(rider: string): string {
  const colors = ['Amber', 'Silver', 'Moss', 'Cobalt', 'Ember', 'Copper', 'Polar', 'Neon'];
  const animals = ['Fox', 'Lynx', 'Hawk', 'Wolf', 'Bear', 'Puma', 'Crow', 'Owl'];
  const value = Number.parseInt(rider.slice(0, 8), 16);
  return colors[value % 8] + animals[Math.floor(value / 8) % 8] + String(Math.floor(value / 64) % 1000).padStart(3, '0');
}
