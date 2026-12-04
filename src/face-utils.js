export function clusterDetections(found, limit = 12, threshold = 0.16) {
  const ranked = [...found].sort((a, b) => b.score * b.area - a.score * a.area);
  const unique = [];
  for (const face of ranked) {
    if (!unique.some(item => Math.hypot(item.cx - face.cx, item.cy - face.cy) < threshold)) unique.push(face);
    if (unique.length >= limit) break;
  }
  return unique.sort((a, b) => a.time - b.time);
}
export function formatFaceTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0');
}
