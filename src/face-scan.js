import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

let detectorPromise;
const loadDetector = async () => {
  if (!detectorPromise) detectorPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
    return FaceDetector.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
        delegate: 'CPU'
      },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.58
    });
  })();
  return detectorPromise;
};

const css = `
.face-scan-panel{grid-column:1/-1;background:linear-gradient(145deg,#171a2a,#111522);border:1px solid #ffffff15;border-radius:14px;padding:19px}
.face-scan-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
.face-scan-title{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:700}
.face-scan-step{font-size:10px;color:#b5a5ff;border:1px solid #806ce455;border-radius:7px;padding:5px 7px}
.face-scan-state{font-size:10px;color:#999fb1}
.face-scan-body{min-height:112px;border:1px dashed #454a60;border-radius:11px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:7px;color:#a5a9ba;text-align:center;padding:16px}
.face-scan-body strong{font-size:12px;color:#e4e5ee}.face-scan-body small{font-size:10px;color:#85899d;line-height:1.6}
.face-scan-progress{height:4px;background:#292d40;border-radius:9px;overflow:hidden;width:100%;max-width:340px;margin-top:6px}
.face-scan-progress i{display:block;height:100%;width:0;background:linear-gradient(90deg,#9c82ff,#65a8ff);transition:width .2s}
.face-scan-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:10px}
.face-scan-card{background:#202438;border:1px solid #ffffff12;border-radius:11px;padding:7px;text-align:left;cursor:pointer;color:#fff;min-width:0}
.face-scan-card.selected{border-color:#a38cff;box-shadow:0 0 0 1px #a38cff55}
.face-scan-card img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:7px;background:#090b12}
.face-scan-card b{display:block;font-size:10px;margin:7px 0 3px}.face-scan-card small{display:block;font-size:9px;color:#8c92a5}
.face-scan-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
.face-scan-btn{background:#282c40;border:1px solid #ffffff16;color:#e5e5ef;border-radius:8px;padding:8px 11px;font-size:10px}
.face-scan-note{font-size:9px;color:#85899d;line-height:1.6;margin-top:11px}
@media(max-width:700px){.face-scan-panel{padding:14px}.face-scan-head{align-items:flex-start;flex-direction:column}.face-scan-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
`;
const style=document.createElement('style');style.textContent=css;document.head.append(style);
let mounted=false,activeVideo=null,scanId=0,faces=[],selected=-1;
const byId=id=>document.getElementById(id);
function makePanel(){
 if(mounted)return;
 const grid=document.querySelector('.studio-grid');if(!grid)return;
 const panel=document.createElement('section');panel.className='face-scan-panel';
 panel.innerHTML=`<div class="face-scan-head"><div class="face-scan-title"><span class="face-scan-step">02</span>自动识别视频人物</div><span class="face-scan-state" id="faceScanState">等待上传视频</span></div>
 <div class="face-scan-body" id="faceScanBody"><strong>上传视频后自动提取人物头像</strong><small>扫描视频画面，检测人脸并生成可选择的人物候选卡片</small></div>
 <div class="face-scan-actions"><button class="face-scan-btn" id="faceScanRetry" type="button">重新扫描</button><span class="face-scan-state">本地浏览器检测 · 不上传人脸数据</span></div>
 <div class="face-scan-note">当前版本执行人脸检测、头像裁切和候选去重；不是身份验证系统。同一人物在不同镜头或位置可能被拆分为多个候选，跨镜头身份合并将在后续版本接入专用特征模型。</div>`;
 grid.append(panel);byId('faceScanRetry').addEventListener('click',()=>{if(activeVideo)scanVideo(activeVideo);});mounted=true;
}
function setState(s){const e=byId('faceScanState');if(e)e.textContent=s;}
function setBody(html){const e=byId('faceScanBody');if(e)e.innerHTML=html;}
function cropFace(video,box,sec){
 const c=document.createElement('canvas'),ctx=c.getContext('2d');
 const w=Math.min(720,video.videoWidth),h=Math.round(w*video.videoHeight/video.videoWidth);c.width=w;c.height=h;ctx.drawImage(video,0,0,w,h);
 const scale=w/video.videoWidth,bx=box.originX*scale,by=box.originY*scale,bw=box.width*scale,bh=box.height*scale;
 const side=Math.max(bw,bh)*1.45,x=Math.max(0,Math.min(w-side,bx+bw/2-side/2)),y=Math.max(0,Math.min(h-side,by+bh/2-side/2));
 const out=document.createElement('canvas');out.width=180;out.height=180;
 out.getContext('2d').drawImage(c,x,y,Math.min(side,w-x),Math.min(side,h-y),0,0,180,180);
 return {url:out.toDataURL('image/jpeg',.82),sec,cx:(bx+bw/2)/w,cy:(by+bh/2)/h,area:bw*bh};
}
function render(){
 if(!faces.length){setBody('<strong>暂未检测到清晰人脸</strong><small>请尝试光线充足、人物正面且脸部无遮挡的视频</small>');setState('未发现人脸');return;}
 const wrap=document.createElement('div');wrap.className='face-scan-grid';
 faces.forEach((f,i)=>{const b=document.createElement('button');b.type='button';b.className='face-scan-card'+(i===selected?' selected':'');
 const img=document.createElement('img');img.src=f.url;img.alt='人物头像候选';const name=document.createElement('b');name.textContent='人物候选 '+(i+1);
 const time=document.createElement('small');time.textContent='视频 '+Math.floor(f.sec/60)+':'+String(Math.floor(f.sec%60)).padStart(2,'0');
 b.append(img,name,time);b.onclick=()=>{selected=i;render();};wrap.append(b);});
 const el=byId('faceScanBody');el.innerHTML='';el.append(wrap);setState('已提取 '+faces.length+' 个头像候选');
}
async function scanVideo(video){
 const my=++scanId;activeVideo=video;faces=[];selected=-1;
 setBody('<strong>正在启动人脸检测模型…</strong><small>首次使用需要下载模型文件，请保持页面打开</small><div class="face-scan-progress"><i id="faceScanBar"></i></div>');setState('加载模型');
 try{
  const detector=await loadDetector();if(my!==scanId)return;
  if(video.readyState<2)await new Promise(resolve=>video.addEventListener('loadeddata',resolve,{once:true}));
  const duration=video.duration;if(!Number.isFinite(duration)||duration<=0)throw new Error('无法读取视频时长');
  const total=Math.min(60,Math.max(1,Math.ceil(duration/1.1)));
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  canvas.width=Math.min(720,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
  const candidates=[];
  for(let i=0;i<total;i++){
   if(my!==scanId)return;
   const sec=total===1?0:duration*i/total;
   await new Promise(resolve=>{let settled=false;const done=()=>{if(settled)return;settled=true;video.removeEventListener('seeked',done);resolve();};video.addEventListener('seeked',done,{once:true});video.currentTime=sec;setTimeout(done,1800);});
   ctx.drawImage(video,0,0,canvas.width,canvas.height);
   const result=detector.detect(canvas);
   for(const det of result.detections||[]){const b=det.boundingBox;if(!b)continue;const area=b.width*b.height;if(area<canvas.width*canvas.height*.0018)continue;candidates.push({...cropFace(video,b,sec),confidence:det.categories?.[0]?.score||0});}
   const bar=byId('faceScanBar');if(bar)bar.style.width=((i+1)/total*100)+'%';setState('扫描画面 '+(i+1)+' / '+total);
  }
  candidates.sort((a,b)=>(b.area*b.confidence)-(a.area*a.confidence));
  for(const c of candidates){const duplicate=faces.some(f=>Math.abs(f.sec-c.sec)<Math.max(2,duration*.09)&&Math.hypot(f.cx-c.cx,f.cy-c.cy)<.14);if(!duplicate)faces.push(c);if(faces.length>=12)break;}
  faces.sort((a,b)=>a.sec-b.sec);selected=faces.length?0:-1;render();
 }catch(e){if(my===scanId){setState('识别失败');setBody('<strong>人脸识别暂时无法启动</strong><small>'+String(e.message||e)+'。请检查网络后点击重新扫描。</small>');}console.error('Face scan failed',e);}
}
function bind(){
 makePanel();
 const video=document.querySelector('.uploaded-preview video');
 if(video&&video!==activeVideo){activeVideo=video;video.addEventListener('loadedmetadata',()=>scanVideo(video),{once:true});if(video.readyState>=1)scanVideo(video);}
}
const observer=new MutationObserver(bind);observer.observe(document.getElementById('root'),{childList:true,subtree:true});
const timer=setInterval(bind,700);
