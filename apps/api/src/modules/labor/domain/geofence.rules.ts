export function isWithinGeofence(
  workerLat: number,
  workerLng: number,
  projectLat: number,
  projectLng: number,
  radiusMeters: number,
): boolean {
  const R = 6371000;
  const dLat = ((projectLat - workerLat) * Math.PI) / 180;
  const dLng = ((projectLng - workerLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((workerLat * Math.PI) / 180) *
      Math.cos((projectLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const distance = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return distance <= radiusMeters;
}
