import React,{useEffect,useRef,useState} from 'react';
import {FaceDetector,FilesetResolver} from '@mediapipe/tasks-vision';
import {Upload,UserRound,LoaderCircle,RefreshCw,CheckCircle2,ImagePlus,Clapperboard,AlertTriangle} from 'lucide-react';
import {clusterDetections,formatFaceTime,getFaceScanTimes} from './face-utils.js';

let detectorTask;
const MODEL_SHA256='b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f';
function errorDetail(error){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 if(error&&typeof error==='object'){
  const parts=[];
  if(error.name)parts.push(String(error.name));
  if(error.type)parts.push('事件类型 '+String(error.type));
  const target=error.target||error.currentTarget;
  if(target?.src)parts.push('资源 '+String(target.src));
  if(target?.status)parts.push('HTTP '+String(target.status));
  if(target?.statusText)parts.push(String(target.statusText));
  if(error.message)parts.push(String(error.message));
  if(parts.length)return parts.join('；');
 }
 return String(error);
}
async function fetchChecked(url,minBytes){
 const response=await fetch(url,{cache:'force-cache',signal:AbortSignal.timeout(45000)});
 if(!response.ok)throw new Error('资源下载失败 HTTP '+response.status+'：'+url);
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.byteLength<minBytes)throw new Error('资源文件不完整：'+url+'（'+bytes.byteLength+' 字节）');
 return bytes;
}
if(import.meta.env.DEV)window.__faceDetectorSelfTest=async()=>{const d=await detector();const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240;return d.detect(canvas).detections.length;};
async function detector(){
 if(!detectorTask){
  detectorTask=(async()=>{
   if(!('WebAssembly' in window))throw new Error('浏览器不支持 WebAssembly');
   const wasmRoot=new URL(import.meta.env.BASE_URL+'mediapipe/wasm/',window.location.href).href;
   const vision=await FilesetResolver.forVisionTasks(wasmRoot);
   const modelUrl=new URL(import.meta.env.BASE_URL+'models/blaze_face_short_range.tflite',window.location.href).href;
   const model=await fetchChecked(modelUrl,100000);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',model)),b=>b.toString(16).padStart(2,'0')).join('');
   if(hash!==MODEL_SHA256)throw new Error('人脸模型完整性校验失败，文件哈希不匹配');
   // Explicitly allow multiple faces in the same frame; MediaPipe's default can be only one.
   return FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetBuffer:model,delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.35,maxResults:10});
  })();
 }
 try{return await detectorTask;}catch(error){detectorTask=null;throw error;}
}
function seekVideo(video,seconds){
 return new Promise((resolve,reject)=>{
  if(video.readyState>=2&&Math.abs(video.currentTime-seconds)<.025){resolve();return;}
  let timer;
  const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
  const done=()=>{cleanup();resolve();};
  const fail=()=>{cleanup();reject(new Error('Safari 无法读取视频帧，请尝试 MP4（H.264）格式'));};
  timer=setTimeout(()=>{cleanup();reject(new Error('读取视频帧超时。请先播放视频几秒，再点重新识别'));},12000);
  video.addEventListener('seeked',done,{once:true});video.addEventListener('error',fail,{once:true});
  try{video.currentTime=seconds;}catch(error){cleanup();reject(error);}
 });
}
export default function App(){
 const videoInput=useRef(null),videoEl=useRef(null),scanLock=useRef(false);
 const [video,setVideo]=useState(null),[faces,setFaces]=useState([]),[chosen,setChosen]=useState(0);
 const photoInput=useRef(null);
 const [replacement,setReplacement]=useState(null),[generationMessage,setGenerationMessage]=useState('');
 const [selectedEngine,setSelectedEngine]=useState('kling-motion');
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后从第 5 秒开始扫描人脸');
 const [error,setError]=useState('');
 useEffect(()=>()=>{if(video?.url)URL.revokeObjectURL(video.url);},[video?.url]);
 useEffect(()=>()=>{if(replacement?.url)URL.revokeObjectURL(replacement.url);},[replacement?.url]);
 const selectVideo=file=>{
  if(!file)return;
  if(!file.type.startsWith('video/')){setError('请选择视频文件');return;}
  setVideo({file,url:URL.createObjectURL(file)});setFaces([]);setChosen(0);setReplacement(null);setGenerationMessage('');setError('');
  setScanMessage('视频已上传，将从第 5 秒开始识别…');
 };
 const selectReplacement=file=>{
  if(!file)return;
  if(!file.type.startsWith('image/')){setError('请选择 JPG、PNG 或 WebP 人物照片');return;}
  if(file.size>20*1024*1024){setError('替换照片不能超过 20 MB');return;}
  setReplacement({file,url:URL.createObjectURL(file)});setGenerationMessage('');setError('');
 };
 const requestGeneration=()=>{
  if(!video||!faces.length||!faces[chosen]||!replacement)return;
  setGenerationMessage(selectedEngine==='kling-motion'?'已选择 Kling Motion Control。后端适配器已开发，但尚未配置 KLING_API_KEY、媒体存储和任务队列，也未完成真实账户验证，因此现在不会提交生成任务。':'已选择 Seedance。后端适配器已开发，但尚未配置 SEEDANCE_API_KEY、SEEDANCE_MODEL、媒体存储和任务队列。注意：Seedance 2.0/2.5 对真实人脸参考有额外限制，不能直接保证实现真实人物替换。');
 };
 const scan=async()=>{
  const v=videoEl.current;if(!v||scanLock.current)return;
  scanLock.current=true;setScanning(true);setFaces([]);setError('');setScanMessage('正在加载本地人脸识别组件…');
  const previousTime=v.currentTime,wasPlaying=!v.paused;let stage='初始化';
  try{
   v.pause();
   if(v.readyState<2){
    stage='等待视频解码';
    const loaded=new Promise((resolve,reject)=>{
     let timer;
     const cleanup=()=>{clearTimeout(timer);v.removeEventListener('loadeddata',done);v.removeEventListener('error',fail);};
     const done=()=>{cleanup();resolve();};
     const fail=()=>{cleanup();reject(new Error('视频解码失败，请尝试 MP4（H.264）格式'));};
     v.addEventListener('loadeddata',done,{once:true});v.addEventListener('error',fail,{once:true});
     timer=setTimeout(()=>{cleanup();reject(new Error('视频首帧加载超时，请先播放视频几秒，再点重新识别'));},20000);
     if(v.readyState>=2)done();
    });
    try{v.muted=true;await v.play();}catch{}
    await loaded;v.pause();
   }
   stage='加载本地识别组件和模型';const d=await detector();
   const duration=v.duration;
   if(!Number.isFinite(duration)||duration<=0||!v.videoWidth||!v.videoHeight)throw new Error('无法读取视频时长或画面尺寸');
   stage='扫描视频画面';
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   const tile=document.createElement('canvas'),tileCtx=tile.getContext('2d');
   if(!ctx||!tileCtx)throw new Error('浏览器无法创建 Canvas 画布');
   // Keep the full frame at higher resolution, then magnify overlapping regions
   // when the wide shot returns fewer than three faces.
   const scale=Math.min(1,1440/v.videoWidth);
   canvas.width=Math.max(1,Math.round(v.videoWidth*scale));canvas.height=Math.max(1,Math.round(v.videoHeight*scale));
   const sampleTimes=getFaceScanTimes(duration,1.5,5,60),samples=sampleTimes.length,found=[];
   if(!samples)throw new Error('视频时长不足 5 秒：人脸扫描从第 5 秒开始，请上传超过 5 秒的视频');
   for(let i=0;i<samples;i++){
    stage='读取视频第 '+(i+1)+'/'+samples+' 帧（从 00:05 开始）';
    const sec=sampleTimes[i];
    await seekVideo(v,Math.max(0,sec));ctx.drawImage(v,0,0,canvas.width,canvas.height);
    const frameDetections=d.detect(canvas).detections||[];
    const boxes=[];
    const addDetections=(detections,region,sourceW,sourceH)=>{
     const sx=region.width/sourceW,sy=region.height/sourceH;
     for(const item of detections){
      const b=item.boundingBox;if(!b)continue;
      const mapped={originX:region.x+b.originX*sx,originY:region.y+b.originY*sy,width:b.width*sx,height:b.height*sy};
      if(mapped.width*mapped.height<canvas.width*canvas.height*.0008)continue;
      boxes.push({b:mapped,score:item.categories?.[0]?.score||0});
     }
    };
    addDetections(frameDetections,{x:0,y:0,width:canvas.width,height:canvas.height},canvas.width,canvas.height);
    if(frameDetections.length<3){
     const rw=Math.round(canvas.width*.68),rh=Math.round(canvas.height*.68);
     const xs=[0,Math.max(0,canvas.width-rw)],ys=[0,Math.max(0,canvas.height-rh)];
     for(const y of [...new Set(ys)])for(const x of [...new Set(xs)]){
      const targetW=Math.min(960,rw),targetH=Math.max(1,Math.round(targetW*rh/rw));
      tile.width=targetW;tile.height=targetH;
      tileCtx.drawImage(canvas,x,y,rw,rh,0,0,targetW,targetH);
      const detections=d.detect(tile).detections||[];
      addDetections(detections,{x,y,width:rw,height:rh},targetW,targetH);
     }
    }
    for(const {b,score} of boxes){
     const pad=Math.max(b.width,b.height)*.22,x=Math.max(0,b.originX-pad),y=Math.max(0,b.originY-pad);
     const w=Math.min(canvas.width-x,b.width+pad*2),h=Math.min(canvas.height-y,b.height+pad*2);
     const side=Math.max(w,h),sx=Math.max(0,Math.min(canvas.width-side,x-(side-w)/2)),sy=Math.max(0,Math.min(canvas.height-side,y-(side-h)/2));
     const cropSide=Math.min(side,canvas.width-sx,canvas.height-sy);
     const out=document.createElement('canvas');out.width=180;out.height=180;
     out.getContext('2d').drawImage(canvas,sx,sy,cropSide,cropSide,0,0,180,180);
     found.push({url:out.toDataURL('image/jpeg',.88),time:sec,score,area:b.width*b.height,faceWidth:b.width/canvas.width,faceHeight:b.height/canvas.height,cx:(b.originX+b.width/2)/canvas.width,cy:(b.originY+b.height/2)/canvas.height});
    }
    setScanMessage('正在识别视频画面… '+Math.round((i+1)/samples*100)+'%');
   }
   const unique=clusterDetections(found,20,.075);setFaces(unique);setChosen(0);
   setScanMessage(unique.length?'识别完成，共找到 '+unique.length+' 个不同位置的人脸':'没有识别到清晰人脸，请换一段人物正面清晰的视频');
  }catch(e){setError('人脸识别失败（'+stage+'）：'+errorDetail(e));setScanMessage('识别失败，可以点击重新识别');}
  finally{
   try{v.muted=false;await seekVideo(v,Math.min(previousTime,Math.max(0,(v.duration||1)-.05)));}catch{}
   if(wasPlaying){try{await v.play();}catch{}}
   scanLock.current=false;setScanning(false);
  }
 };
 return <main className="app face-only">
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>视频分析 · 人物替换 · AI 视频生成</small></div><span className="quality">四步工作流</span></header>
  <section className="intro"><span>AI VIDEO WORKFLOW</span><h1>从原视频到<em>人物替换</em></h1><p>上传原视频、选择目标人物、添加替换照片，再进入生成步骤。当前素材仅在本机预览；生成引擎接入后才能提交生成任务。</p></section>
  <section className="step">
   <div className="stephead"><b><i>1</i> 上传原视频</b><small>MP4 / MOV</small></div>
   {!video?<button className="uploadbox" onClick={()=>videoInput.current?.click()}><Upload/><b>点击上传视频</b><span>从 iPhone 相册选择视频</span></button>:<div className="media"><video ref={videoEl} src={video.url} controls playsInline muted preload="auto" onLoadedData={()=>{if(!scanLock.current)scan();}}/><div className="mediafoot"><span>{video.file.name}</span><button onClick={()=>{setVideo(null);setFaces([]);setReplacement(null);setGenerationMessage('');setError('');setScanMessage('上传视频后从第 5 秒开始扫描人脸');if(videoInput.current)videoInput.current.value='';}}>更换视频</button></div></div>}
   <input ref={videoInput} hidden type="file" accept="video/mp4,video/quicktime,video/*" onChange={e=>selectVideo(e.target.files?.[0])}/>
  </section>
  <section className="step">
   <div className="stephead"><b><i>2</i> 识别人脸并选择</b><small>{faces.length?faces.length+' 个候选':''}</small></div>
   <div className="scanstate">{scanning?<><LoaderCircle className="spin"/>{scanMessage}</>:<><UserRound/>{scanMessage}</>}</div>
   {faces.length>0&&<div className="facegrid">{faces.map((face,i)=><button key={i} className={'face '+(chosen===i?'selected':'')} onClick={()=>{setChosen(i);setGenerationMessage('');}}><img src={face.url} alt={'人脸候选 '+(i+1)}/><span>{chosen===i?'✓ 已选择':'人物 '+(i+1)}</span><small className="face-time">{formatFaceTime(face.time)}</small></button>)}</div>}
   {video&&!scanning&&<button className="rescan" onClick={scan}><RefreshCw size={14}/> 重新识别</button>}
   {error&&<div className="error">{error}</div>}
   {faces.length>0&&<div className="selected-summary"><CheckCircle2 size={15}/> 当前选择：人物 {chosen+1}，将替换此人物</div>}
  </section>
  <section className="step">
   <div className="stephead"><b><i>3</i> 添加替换人物照片</b><small>JPG / PNG / WebP · 最大 20 MB</small></div>
   {!replacement?<button className="photobox" disabled={!faces.length} onClick={()=>photoInput.current?.click()}><ImagePlus/><b>{faces.length?'点击上传替换人物照片':'请先完成第二步并选择目标人物'}</b><span>建议上传正脸、光线清晰的人物照片</span></button>:<div className="photochosen"><img src={replacement.url} alt="替换人物照片预览"/><div><b>{replacement.file.name}</b><small>已添加替换照片 · 将用于替换人物 {chosen+1}</small></div><button onClick={()=>photoInput.current?.click()}>更换照片</button></div>}
   <input ref={photoInput} id="replacement-photo-input" hidden type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={e=>selectReplacement(e.target.files?.[0])}/>
   {replacement&&<button className="rescan" onClick={()=>{setReplacement(null);setGenerationMessage('');if(photoInput.current)photoInput.current.value='';}}>移除照片</button>}
   <p className="disclaimer">请使用你本人或已获得授权的人物照片。照片当前仅在本机预览，尚未上传至生成服务。</p>
  </section>
  <section className="step">
   <div className="stephead"><b><i>4</i> 生成替换视频</b><small>{video&&faces.length&&replacement?'素材已准备':'等待前三步完成'}</small></div>
   <div className="engine-picker-options" role="group" aria-label="选择视频生成引擎">
    <button type="button" className={selectedEngine==='kling-motion'?'active':''} aria-pressed={selectedEngine==='kling-motion'} onClick={()=>{setSelectedEngine('kling-motion');setGenerationMessage('');}}>Kling Motion Control<br/><small>优先：动作跟随与人物外观参考</small></button>
    <button type="button" className={selectedEngine==='seedance'?'active':''} aria-pressed={selectedEngine==='seedance'} onClick={()=>{setSelectedEngine('seedance');setGenerationMessage('');}}>Seedance<br/><small>备选：参考视频生成（人脸限制）</small></button>
   </div>
   <button className="generate" disabled={!video||!faces.length||!replacement||scanning} onClick={requestGeneration}><Clapperboard size={17}/> 使用所选引擎生成</button>
   <div className="enginehint"><AlertTriangle size={15}/><span>后端请求适配器已开发并加入自动化模拟测试；但任务 API、用户鉴权、媒体对象存储和持久化队列尚未上线，凭据也未配置。现在不会提交付费任务或伪造进度。</span></div>
   {selectedEngine==='seedance'&&<p className="disclaimer">Seedance 2.0/2.5 官方文档限制直接使用包含真实人脸的参考图像或视频；需先验证官方授权肖像资产流程。</p>}
   {generationMessage&&<div className="error" role="status">{generationMessage}</div>}
  </section>
  <footer>AI VIDEO STUDIO <span>先选目标人物，再上传替换照片</span></footer>
 </main>;
}
