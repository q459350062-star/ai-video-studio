import assert from 'node:assert/strict';
import { clusterDetections, formatFaceTime } from '../src/face-utils.js';
const sample = [
 {cx:.2,cy:.2,score:.8,area:100,time:4},
 {cx:.21,cy:.2,score:.9,area:120,time:1},
 {cx:.7,cy:.5,score:.7,area:80,time:2},
 {cx:.9,cy:.9,score:.3,area:10,time:3}
];
const grouped = clusterDetections(sample);
assert.equal(grouped.length,3,'nearby detections should collapse into one candidate');
assert.equal(grouped[0].time,1,'representative should retain highest-confidence detection');
assert.equal(formatFaceTime(0),'0:00');
assert.equal(formatFaceTime(65),'1:05');
assert.equal(formatFaceTime(125),'2:05');
assert.equal(clusterDetections(sample,2).length,2);
console.log('PASS: face candidate clustering and timestamp formatting.');
