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
 const [apiPassword,setApiPassword]=useState(''),[apiToken,setApiToken]=useState(''),[consent,setConsent]=useState(false),[generationJob,setGenerationJob]=useState(null),[resultUrl,setResultUrl]=useState('');
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后从第 5 秒开始扫描人脸');
 const [error,setError]=useState('');
 useEffect(()=>()=>{if(video?.url)URL.revokeObjectURL(video.url);},[video?.url]);
 useEffect(()=>()=>{if(replacement?.url)URL.revokeObjectURL(replacement.url);},[replacement?.url]);
 const selectVideo=file=>{
  if(!file)return;
  if(!file.type.startsWith('video/')){setError('请选择视频文件');return;}
  if(file.size>100*1024*1024){setError('Kling Motion Control 原视频不能超过 100 MB');return;}
  setVideo({file,url:URL.createObjectURL(file)});setFaces([]);setChosen(0);setReplacement(null);setGenerationMessage('');setGenerationJob(null);setResultUrl('');setError('');
  setScanMessage('视频已上传，将从第 5 秒开始识别…');
 };
 const selectReplacement=file=>{
  if(!file)return;
  if(!['image/jpeg','image/png'].includes(file.type)){setError('Kling Motion Control 人物照片请使用 JPG 或 PNG 格式');return;}
  if(file.size>10*1024*1024){setError('替换照片不能超过 10 MB');return;}
  setReplacement({file,url:URL.createObjectURL(file)});setGenerationMessage('');setError('');
 };
 const requestGeneration=async()=>{
  if(!video||!faces.length||!faces[chosen]||!replacement||scanning)return;
  if(selectedEngine==='seedance'){setGenerationMessage('当前流程涉及真实人物参考素材。Seedance 2.0/2.5 不支持直接提交含真实人脸的参考图/视频；官方授权肖像资产流程尚未接入，因此已阻止提交。');return;}
  const apiBase=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
  if(!apiBase){setGenerationMessage('后端 API 尚未部署或未设置 VITE_API_BASE_URL。前端不会伪造生成进度。');return;}
  if(!consent){setGenerationMessage('请先确认你拥有原视频和替换人物肖像的使用授权。');return;}
  const sourceDuration=videoEl.current?.duration;
  if(!Number.isFinite(sourceDuration)||sourceDuration<3||sourceDuration>30){setGenerationMessage('Kling Motion Control 要求原视频时长为 3–30 秒。请先剪辑视频后再上传。');return;}
  setGenerationMessage('正在连接视频生成服务…');setGenerationJob(null);setResultUrl('');
  try{
   let token=apiToken;
   if(!token){
    if(!apiPassword){setGenerationMessage('请输入工作室访问密码后再开始。');return;}
    const login=await fetch(apiBase+'/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:apiPassword})});
    const loginBody=await login.json();
    if(!login.ok)throw new Error(loginBody.error?.message||'登录失败');
    token=loginBody.token;setApiToken(token);setApiPassword('');
   }
   const auth={authorization:'Bearer '+token};
   const registryResponse=await fetch(apiBase+'/v1/providers');
   const registry=await registryResponse.json();
   const klingProvider=registry.providers?.find(item=>item.id==='kling-motion');
   if(!registryResponse.ok||klingProvider?.status!=='configured_pending_validation')throw new Error('服务器尚未配置 KLING_API_KEY，已停止上传，未提交任何生成任务。');
   const upload=async(kind,file)=>{
    const contentType=file.type||(kind==='video'?(file.name.toLowerCase().endsWith('.mov')?'video/quicktime':'video/mp4'):'image/jpeg');
    const ticket=await fetch(apiBase+'/v1/uploads',{method:'POST',headers:{...auth,'content-type':'application/json'},body:JSON.stringify({kind,contentType,size:file.size})});
    const ticketBody=await ticket.json();
    if(!ticket.ok)throw new Error(ticketBody.error?.message||'无法创建上传链接');
    const sent=await fetch(ticketBody.uploadUrl,{method:'PUT',headers:{'content-type':contentType},body:file});
    if(!sent.ok)throw new Error('媒体上传失败 HTTP '+sent.status+'；请检查对象存储 CORS 配置');
    return ticketBody.key;
   };
   setGenerationMessage('正在安全上传原视频…');
   const sourceKey=await upload('video',video.file);
   setGenerationMessage('正在上传替换人物照片…');
   const imageKey=await upload('image',replacement.file);
   setGenerationMessage('正在创建 Kling Motion Control 任务…');
   const created=await fetch(apiBase+'/v1/jobs',{method:'POST',headers:{...auth,'content-type':'application/json'},body:JSON.stringify({
    provider:'kling-motion',sourceKey,imageKey,prompt:'Replace the selected person with the authorized person in the reference image. Preserve the original reference video motion, timing, body movement and framing as closely as possible.',duration:sourceDuration,targetFace:{time:faces[chosen].time,x:faces[chosen].cx,y:faces[chosen].cy},resolution:'1080p',characterOrientation:'video',audio:'original',authorizedUse:true
   })});
   const createdBody=await created.json();
   if(!created.ok)throw new Error(createdBody.error?.message||'生成任务创建失败');
   setGenerationJob(createdBody.job);setGenerationMessage('任务已进入后台队列，正在等待 Kling 处理…');
   for(let i=0;i<180;i++){
    await new Promise(resolve=>setTimeout(resolve,5000));
    const check=await fetch(apiBase+'/v1/jobs/'+createdBody.job.id,{headers:auth});
    const checkBody=await check.json();
    if(!check.ok)throw new Error(checkBody.error?.message||'查询生成任务失败');
    const job=checkBody.job;setGenerationJob(job);
    if(job.status==='succeeded'&&job.resultUrl){setResultUrl(job.resultUrl);setGenerationMessage('生成完成，已取得成片。');return;}
    if(job.status==='failed'||job.status==='cancelled')throw new Error(job.error?.message||'生成任务失败');
    setGenerationMessage('后台生成中：'+job.status+'（'+Math.round((i+1)/180*100)+'% 查询进度）');
   }
   throw new Error('等待生成超时。任务仍保存在后台，可稍后重新查询。');
  }catch(e){setGenerationMessage('生成失败：'+errorDetail(e));}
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
   <div className="stephead"><b><i>3</i> 添加替换人物照片</b><small>JPG / PNG · 最大 10 MB</small></div>
   {!replacement?<button className="photobox" disabled={!faces.length} onClick={()=>photoInput.current?.click()}><ImagePlus/><b>{faces.length?'点击上传替换人物照片':'请先完成第二步并选择目标人物'}</b><span>建议上传正脸、光线清晰的人物照片</span></button>:<div className="photochosen"><img src={replacement.url} alt="替换人物照片预览"/><div><b>{replacement.file.name}</b><small>已添加替换照片 · 将用于替换人物 {chosen+1}</small></div><button onClick={()=>photoInput.current?.click()}>更换照片</button></div>}
   <input ref={photoInput} id="replacement-photo-input" hidden type="file" accept="image/jpeg,image/png" onChange={e=>selectReplacement(e.target.files?.[0])}/>
   {replacement&&<button className="rescan" onClick={()=>{setReplacement(null);setGenerationMessage('');if(photoInput.current)photoInput.current.value='';}}>移除照片</button>}
   <p className="disclaimer">请使用你本人或已获得授权的人物照片。照片当前仅在本机预览，尚未上传至生成服务。</p>
  </section>
  <section className="step">
   <div className="stephead"><b><i>4</i> 生成替换视频</b><small>{video&&faces.length&&replacement?'素材已准备':'等待前三步完成'}</small></div>
   <div className="engine-picker-options" role="group" aria-label="选择视频生成引擎">
    <button type="button" className={selectedEngine==='kling-motion'?'active':''} aria-pressed={selectedEngine==='kling-motion'} onClick={()=>{setSelectedEngine('kling-motion');setGenerationMessage('');}}>Kling Motion Control<br/><small>动作跟随与人物外观参考</small></button>
    <button type="button" className={selectedEngine==='seedance'?'active':''} aria-pressed={selectedEngine==='seedance'} onClick={()=>{setSelectedEngine('seedance');setGenerationMessage('');}}>Seedance<br/><small>真实人脸流程暂不可用</small></button>
   </div>
   {selectedEngine==='kling-motion'&&!apiToken&&<label className="api-login">工作室访问密码<input type="password" autoComplete="current-password" value={apiPassword} onChange={e=>setApiPassword(e.target.value)} placeholder="输入服务器配置的访问密码"/></label>}
   <label className="consent-row"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> 我确认拥有原视频及替换人物肖像的使用授权，并同意将素材发送给所选生成服务处理。</label>
   <button className="generate" disabled={!video||!faces.length||!replacement||scanning||!consent} onClick={requestGeneration}><Clapperboard size={17}/> 提交真实生成任务</button>
   <div className="enginehint"><AlertTriangle size={15}/><span>生成需要已部署的 API、PostgreSQL、S3 兼容对象存储和 Kling API Key。多人视频会把所选人脸的位置写入提示词，但 Kling 没有硬性人物 ID 锁定，不能保证只替换所选人物。提交后会调用付费生成服务。</span></div>
   {selectedEngine==='seedance'&&<p className="disclaimer">Seedance 2.0/2.5 不支持直接输入包含真实人脸的参考图/视频；官方授权肖像资产工作流尚未实现，因此后端会拒绝此类任务。</p>}
   {generationJob&&<div className="selected-summary">任务编号：{generationJob.id} · 状态：{generationJob.status}</div>}
   {resultUrl&&<div className="media"><video src={resultUrl} controls playsInline preload="metadata"/><a href={resultUrl} target="_blank" rel="noreferrer">打开生成成片</a></div>}
   {generationMessage&&<div className="error" role="status">{generationMessage}</div>}
  </section>
  <footer>AI VIDEO STUDIO <span>先选目标人物，再上传替换照片</span></footer>
 </main>;
}
