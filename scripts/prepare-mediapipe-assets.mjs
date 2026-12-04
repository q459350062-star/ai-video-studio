import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const output = join(process.cwd(), 'public', 'mediapipe', 'wasm');
const files = [
 {name:'vision_wasm_internal.js',url:'https://storage.googleapis.com/mediapipe-assets/wasm/vision_wasm_internal.js?generation=1733776183245106',sha256:'4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb',minBytes:100000},
 {name:'vision_wasm_internal.wasm',url:'https://storage.googleapis.com/mediapipe-assets/wasm/vision_wasm_internal.wasm?generation=1733776185044729',sha256:'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7',minBytes:1000000},
 {name:'vision_wasm_nosimd_internal.js',url:'https://storage.googleapis.com/mediapipe-assets/wasm/vision_wasm_nosimd_internal.js?generation=1733776186780167',sha256:'927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f',minBytes:100000},
 {name:'vision_wasm_nosimd_internal.wasm',url:'https://storage.googleapis.com/mediapipe-assets/wasm/vision_wasm_nosimd_internal.wasm?generation=1733776188639956',sha256:'3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4',minBytes:1000000}
];
await mkdir(output,{recursive:true});
for(const file of files){
 const response=await fetch(file.url,{signal:AbortSignal.timeout(90000)});
 if(!response.ok)throw new Error(`MediaPipe download failed: ${file.name} HTTP ${response.status}`);
 const bytes=Buffer.from(await response.arrayBuffer());
 const hash=createHash('sha256').update(bytes).digest('hex');
 if(bytes.length<file.minBytes||hash!==file.sha256)throw new Error(`MediaPipe integrity check failed: ${file.name}; ${bytes.length} bytes; SHA-256 ${hash}`);
 await writeFile(join(output,file.name),bytes);
 console.log(`PASS ${file.name}: ${bytes.length} bytes; SHA-256 verified`);
}
