export function clusterDetections(found, limit = 12, threshold = 0.16) {
  const ranked = [...found].sort((a, b) => b.score * b.area - a.score * a.area);
  const unique = [];
  for (const face of ranked) {
    const duplicate = unique.some(item => {
      const distance = Math.hypot(item.cx - face.cx, item.cy - face.cy);
      // Use face scale to avoid merging two adjacent people just because their
      // normalized centers are close. Fall back to the legacy threshold for
      // older detections without box dimensions.
      const aWidth = Number(item.faceWidth) || 0;
      const bWidth = Number(face.faceWidth) || 0;
      const adaptiveThreshold = aWidth > 0 && bWidth > 0
        ? Math.min(threshold, Math.max(0.018, Math.min(aWidth, bWidth) * 0.55))
        : threshold;
      return distance < adaptiveThreshold;
    });
    if (!duplicate) unique.push(face);
    if (unique.length >= limit) break;
  }
  return unique.sort((a, b) => a.time - b.time);
}

export function formatFaceTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0');
}
export function getFaceScanTimes(duration, interval = 1.5, start = 5, limit = 60) {
  const total = Number(duration);
  if (!Number.isFinite(total) || total <= start || interval <= 0 || limit <= 0) return [];
  const times = [];
  for (let time = start; time < total - 0.05 && times.length < limit; time += interval) {
    times.push(Number(time.toFixed(3)));
  }
  return times;
}
