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
 const [replacement,setReplacement]=useState(null),[generationMessage,setGenerationMessage]=useState(''),[exporting,setExporting]=useState(false);
 const [generationJob,setGenerationJob]=useState(null),[resultUrl,setResultUrl]=useState('');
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
 const exportFreePackage=async()=>{
  if(!video||!faces.length||!faces[chosen]||!replacement||scanning)return;
  try{
   setExporting(true);setGenerationMessage('正在整理本地素材包…');
   const imageData=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('无法读取替换人物照片'));reader.readAsDataURL(replacement.file);});
   const selected=faces[chosen];
   const payload={format:'AI Video Studio Free Preparation Package',version:1,createdAt:new Date().toISOString(),note:'This is a local preparation package, not a generated or face-swapped video. No media was uploaded to a server.',sourceVideo:{name:video.file.name,type:video.file.type,size:video.file.size,durationSeconds:videoEl.current?.duration||null},faceScan:{startsAtSeconds:5,selectedFace:{index:chosen+1,timeSeconds:selected.time,normalizedCenter:{x:selected.cx,y:selected.cy},cropDataUrl:selected.url},candidates:faces.map((face,index)=>({index:index+1,timeSeconds:face.time,normalizedCenter:{x:face.cx,y:face.cy},cropDataUrl:face.url}))},replacementImage:{name:replacement.file.name,type:replacement.file.type,dataUrl:imageData},suggestedPrompt:'Replace only the selected person with the person in the replacement image. Preserve the original video motion, timing, body movement, framing and audio. Keep all other people unchanged. The selected face location is an approximate visual hint, not a guaranteed identity lock.',privacy:'The original video remains on this device. This JSON includes face crops and the replacement photo; store and share it carefully.'};
   const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='ai-video-studio-free-package.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setGenerationMessage('已触发 Safari 下载。请在浏览器下载列表确认 ai-video-studio-free-package.json；这是素材包，不是成片。');
  }catch(error){setGenerationMessage('素材包导出失败：'+errorDetail(error));}
  finally{setExporting(false);}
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
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>视频分析 · 人物选择 · 免费素材准备</small></div><span className="quality">四步工作流</span></header>
  <section className="intro"><span>AI VIDEO WORKFLOW</span><h1>从原视频到<em>人物替换</em></h1><p>上传原视频、选择目标人物、添加替换照片，再进入生成步骤。免费本地模式：识别人脸、选择人物、准备替换素材并导出素材包；不上传视频、不产生服务器费用。</p></section>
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
   <div className="stephead"><b><i>4</i> 导出免费制作素材</b><small>{video&&faces.length&&replacement?'素材已准备':'等待前三步完成'}</small></div>
   <div className="enginehint"><AlertTriangle size={15}/><span>当前采用零成本本地模式：视频、人脸检测和照片预览都在 iPhone 浏览器中处理，不需要服务器或 API Key。此模式可以导出制作素材包，但不能在本网站内完成 AI 换脸视频生成。Kling / Seedance 云端生成通常需要付费额度。</span></div>
   <button className="generate" disabled={!video||!faces.length||!replacement||scanning||exporting} onClick={exportFreePackage}><Clapperboard size={17}/> 导出免费制作素材包</button>
   <p className="disclaimer">导出的 JSON 包含人脸截图和替换照片，请妥善保管。原视频不会上传。素材包不是成片，也不会伪造生成进度。</p>
   {generationMessage&&<div className={generationMessage.startsWith('素材包导出失败')?'error':'export-status'} role="status">{generationMessage}</div>}
  </section>
  <section className="step">
   <div className="stephead"><b><i>5</i> 在线 AI 人物替换（免费体验入口）</b><small>第三方服务 · 非本站引擎</small></div>
   <p className="disclaimer">已筛选出可尝试的 Wan2.2 Animate 人物替换演示。它比单纯换脸更接近“换整个人并保留动作”。点击后会离开本站；你需要在第三方页面重新上传原视频和替换照片。本站选中的人脸不会自动同步过去。上传前请确认素材有授权，并接受第三方处理及其隐私政策。</p>
   <div className="enginehint"><AlertTriangle size={15}/><span>推荐测试流程：①先准备 2 秒短视频；②打开主入口，上传原视频和替换人物照片；③选择 Character Swap（人物替换），在遮罩/高级选择中点击要替换的人物；④先选 Low Res 生成并检查结果。免费额度、排队和服务状态由第三方控制，不保证一直可用；本站不会自动上传你的素材。</span></div>
   <a className="generate" href="https://huggingface.co/spaces/alexnasa/Wan2.2-Animate-ZEROGPU" target="_blank" rel="noreferrer">单独打开主试用引擎 ↗</a>
   <a className="rescan" href="https://www.modelscope.cn/studios/Wan-AI/Wan2.2-Animate" target="_blank" rel="noreferrer">官方 ModelScope 演示入口 ↗</a>
   <a className="rescan" href="https://huggingface.co/spaces/IA7Cast/Wan2.2-Animate" target="_blank" rel="noreferrer">社区备用入口（可能使用运营者云 API）↗</a>
   <a className="rescan" href="https://wan2.video/zh/video-character-replacement" target="_blank" rel="noreferrer">中文操作说明：人物替换与遮罩选择 ↗</a>
   <div className="enginehint"><AlertTriangle size={15}/><span>主引擎实际使用 Wan2.2 Animate 14B、SAM2 遮罩和 ZeroGPU。官方代码显示 2 秒低分辨率任务在界面中的估算约为 110 秒 GPU 额度（实际耗时和额度计费以 Space 页面为准）；免费账户每日 GPU 额度有限，可能排队或失败。不要打开任何付费升级或充值选项。</span></div>
   <div className="engine-embed-wrap">
    <div className="engine-embed-head"><b>Wan2.2 Animate 在线工作区</b><small>第三方页面嵌入 · 上传后素材会发送给 Hugging Face Space</small></div>
    <iframe className="engine-embed" title="Wan2.2 Animate Character Swap" src="https://alexnasa-wan2-2-animate-zerogpu.hf.space/?__theme=dark" loading="lazy" referrerPolicy="no-referrer" allow="clipboard-read; clipboard-write; fullscreen" allowFullScreen/>
    <p className="disclaimer">如果内嵌窗口无法加载，请使用上方“单独打开主试用引擎”。本站本地识别的人脸和照片不会自动传给第三方；请在工作区重新上传并选择目标人物。替换照片建议用清晰全身照，人物大小和体态尽量接近原视频。若目标人物从第 5 秒后才出现，先用 iPhone「照片」编辑功能把包含目标人物的片段裁成约 2 秒，并让该人物出现在片段开头。进入工作区后选 Character Swap、Low Res、2 秒；多人视频请打开 Advanced Masking，在目标人物身上点选包含区域，并对不需要替换的人物点选排除区域。</p>
   </div>
  </section>
  <footer>AI VIDEO STUDIO <span>先选目标人物，再上传替换照片</span></footer>
 </main>;
}
