import assert from 'node:assert/strict';
import { clusterDetections, formatFaceTime } from '../src/face-utils.js';

const sample = [
 {cx:.2,cy:.2,score:.8,area:100,time:4},
 {cx:.21,cy:.2,score:.9,area:120,time:1},
 {cx:.7,cy:.5,score:.7,area:80,time:2},
 {cx:.9,cy:.9,score:.3,area:10,time:3}
];
const grouped = clusterDetections(sample);
assert.equal(grouped.length,3,'nearby detections without box metadata should retain legacy grouping');
assert.equal(grouped[0].time,1,'representative should retain highest-confidence detection');

// Repeated observations of the same person should merge, while adjacent faces
// with their own non-overlapping face-scale spacing should remain separate.
const threePeople = [
 {cx:.30,cy:.42,faceWidth:.10,score:.9,area:900,time:0},
 {cx:.32,cy:.425,faceWidth:.095,score:.8,area:850,time:1},
 {cx:.405,cy:.42,faceWidth:.10,score:.9,area:900,time:0},
 {cx:.62,cy:.42,faceWidth:.11,score:.9,area:950,time:0}
];
const people = clusterDetections(threePeople,20,.075);
assert.equal(people.length,3,'three adjacent people should remain three candidates');
assert.equal(people.filter(x=>x.cx<.36).length,1,'repeat observations of one person should merge');

assert.equal(formatFaceTime(0),'0:00');
assert.equal(formatFaceTime(65),'1:05');
assert.equal(formatFaceTime(125),'2:05');
assert.equal(clusterDetections(sample,2).length,2);
console.log('PASS: candidate clustering, close multi-person separation, and timestamps.');
