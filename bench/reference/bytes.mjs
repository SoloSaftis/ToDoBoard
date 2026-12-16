const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];

export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 0) throw new RangeError('bytes must be a whole number of at least 0');
  if (bytes < 1024) return `${bytes} B`;
  let unit = 0;
  let value = bytes;
  while (value >= 1024 && unit < UNITS.length - 1) { value /= 1024; unit += 1; }
  let rounded = Math.round(value * 10) / 10;
  if (rounded >= 1024 && unit < UNITS.length - 1) { rounded = Math.round((rounded / 1024) * 10) / 10; unit += 1; }
  return `${String(rounded)} ${UNITS[unit]}`;
}
