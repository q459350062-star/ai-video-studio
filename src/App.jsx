import React,{useEffect,useRef,useState} from 'react';
import {Client,handle_file as handleFile} from '@gradio/client';
import {FaceDetector,FilesetResolver} from '@mediapipe/tasks-vision';
import {FACE_SPACE,FACE_SPACE_URL,WAN_SPACE,WAN_SPACE_URL,findVideoEndpoint,findVideoUrl,buildFaceSwapPayload,buildWanPayload} from './gradio-adapter.js';
import {Upload,UserRound,ImagePlus,Download,LoaderCircle,RefreshCw,CheckCircle2,Video,ShieldCheck} from 'lucide-react';

const SPACE=FACE_SPACE;
const SPACE_URL=FACE_SPACE_URL;
let detectorTask;
function errorDetail(error){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 if(error&&typeof error==='object'){
  const parts=[];
  if(error.name)parts.push(String(error.name));
  if(error.type)parts.push('事件类型 '+String(error.type));
  if(error.target?.status)parts.push('HTTP '+error.target.status);
  if(error.target?.statusText)parts.push(String(error.target.statusText));
  if(error.message)parts.push(String(error.message));
  if(parts.length)return parts.join('：');
 }
 return String(error);
}
async function loadFaceModel(url){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch(url,{mode:'cors',cache:'force-cache',signal:controller.signal});
  if(!response.ok)throw new Error('模型服务器返回 HTTP '+response.status+' '+response.statusText);
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength<100000)throw new Error('模型文件不完整：仅收到 '+bytes.byteLength+' 字节');
  return new Uint8Array(bytes);
 }catch(error){
  if(error?.name==='AbortError')throw new Error('模型下载超时（25 秒）');
  if(error instanceof TypeError)throw new Error('浏览器无法读取模型文件，可能是模型源跨域或连接被拦截：'+error.message);
  throw error;
 }finally{clearTimeout(timer);}
}
async function detector(){
 if(!detectorTask){
  detectorTask=(async()=>{
   if(!('WebAssembly' in window))throw new Error('当前浏览器不支持 WebAssembly，请使用最新版 Safari');
   let vision,visionError;
   for(const wasmRoot of ['https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm','https://unpkg.com/@mediapipe/tasks-vision@0.10.22/wasm']){
    try{vision=await FilesetResolver.forVisionTasks(wasmRoot);break;}
    catch(error){visionError=errorDetail(error);}
   }
   if(!vision)throw new Error('识别运行组件加载失败：'+(visionError||'两个 CDN 均不可用'));
   const modelUrls=[
    'https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range/resolve/main/blaze_face_short_range.tflite',
    'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
   ];
   const failures=[];
   for(const url of modelUrls){
    try{
     const modelAssetBuffer=await loadFaceModel(url);
     return await FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetBuffer,delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.45});
    }catch(error){failures.push(new URL(url).hostname+'：'+errorDetail(error));}
   }
   throw new Error('两个模型源均未能加载。'+failures.join('；'));
  })();
 }
 try{return await detectorTask;}catch(error){detectorTask=null;throw error;}
}
function readableError(error){
 return errorDetail(error)||'未知错误（浏览器未返回错误详情）。请重新加载页面后重试。';
}
function seekVideo(video,seconds){
 return new Promise((resolve,reject)=>{
  if(video.readyState>=2&&Math.abs(video.currentTime-seconds)<.025){resolve();return;}
  let timer;
  const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
  const done=()=>{cleanup();resolve();};
  const fail=()=>{cleanup();reject(new Error('视频定位失败，请重新上传或转换视频格式'));};
  timer=setTimeout(()=>{cleanup();reject(new Error('视频帧读取超时。iPhone Safari 可能尚未解码视频，请先播放视频几秒后重新识别'));},12000);
  video.addEventListener('seeked',done,{once:true});video.addEventListener('error',fail,{once:true});
  try{video.currentTime=seconds;}catch(error){cleanup();reject(error);}
 });
}
export default function App(){
 const videoInput=useRef(null),photoInput=useRef(null),videoEl=useRef(null),scanLock=useRef(false);
 const [video,setVideo]=useState(null),[faces,setFaces]=useState([]),[chosen,setChosen]=useState(0),[photo,setPhoto]=useState(null);
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后自动识别人脸，识别结果可点选');
 const [generating,setGenerating]=useState(false),[jobMessage,setJobMessage]=useState('等待开始'),[result,setResult]=useState(null),[error,setError]=useState('');
 const [engine,setEngine]=useState('wan');
 useEffect(()=>()=>{if(video?.url)URL.revokeObjectURL(video.url);},[video?.url]);
 useEffect(()=>()=>{if(photo?.url)URL.revokeObjectURL(photo.url);},[photo?.url]);
 const selectVideo=f=>{
  if(!f)return;
  if(!f.type.startsWith('video/')){setError('请选择视频文件');return;}
  setVideo({file:f,url:URL.createObjectURL(f)});setFaces([]);setChosen(0);setPhoto(null);setResult(null);setError('');setScanMessage('视频已上传，准备自动识别人脸…');
 };
 const scan=async()=>{
  const v=videoEl.current;if(!v||scanLock.current)return;
  scanLock.current=true;setScanning(true);setFaces([]);setError('');setScanMessage('正在加载识别模型…');
  const previousTime=v.currentTime,wasPlaying=!v.paused;let stage='准备视频解码';
  try{
   v.pause();
   if(v.readyState<2){stage='等待视频首帧解码';await new Promise((resolve,reject)=>{let timer;const cleanup=()=>{clearTimeout(timer);v.removeEventListener('loadeddata',done);v.removeEventListener('error',fail);};const done=()=>{cleanup();resolve();};const fail=()=>{cleanup();reject(new Error('Safari 无法解码该视频，请尝试 MP4（H.264）格式'));};v.addEventListener('loadeddata',done,{once:true});v.addEventListener('error',fail,{once:true});timer=setTimeout(()=>{cleanup();reject(new Error('视频首帧解码超时，请先点播放等待画面出现，再点重新识别'));},15000);if(v.readyState>=2)done();});}
   stage='加载人脸识别组件和模型';const d=await detector();
   const duration=v.duration;if(!Number.isFinite(duration)||duration<=0||!v.videoWidth||!v.videoHeight)throw Error('无法读取视频时长或画面尺寸');
   stage='创建视频识别画布';const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('浏览器无法创建 Canvas 画布');
   canvas.width=Math.min(960,v.videoWidth);canvas.height=Math.max(1,Math.round(canvas.width*v.videoHeight/v.videoWidth));
   const samples=Math.min(60,Math.max(1,Math.ceil(duration/1.5))),found=[];
   for(let i=0;i<samples;i++){
    stage='读取视频第 '+(i+1)+'/'+samples+' 帧';const sec=samples===1?Math.min(.15,duration*.5):Math.min(duration-.05,Math.max(.1,duration*i/samples));await seekVideo(v,Math.max(0,sec));
    ctx.drawImage(v,0,0,canvas.width,canvas.height);
    const detections=d.detect(canvas).detections||[];
    detections.forEach((item,faceOrder)=>{
     const b=item.boundingBox;if(!b||b.width*b.height<canvas.width*canvas.height*.002)return;
     const pad=Math.max(b.width,b.height)*.22,x=Math.max(0,b.originX-pad),y=Math.max(0,b.originY-pad),w=Math.min(canvas.width-x,b.width+pad*2),h=Math.min(canvas.height-y,b.height+pad*2);
     const side=Math.max(w,h),sx=Math.max(0,Math.min(canvas.width-side,x-(side-w)/2)),sy=Math.max(0,Math.min(canvas.height-side,y-(side-h)/2));
     const out=document.createElement('canvas');out.width=180;out.height=180;
     out.getContext('2d').drawImage(canvas,sx,sy,Math.min(side,canvas.width-sx),Math.min(side,canvas.height-sy),0,0,180,180);
     found.push({url:out.toDataURL('image/jpeg',.86),time:sec,score:item.categories?.[0]?.score||0,area:b.width*b.height,cx:(b.originX+b.width/2)/canvas.width,cy:(b.originY+b.height/2)/canvas.height,faceIndex:faceOrder+1});
    });
    setScanMessage('正在识别… '+Math.round((i+1)/samples*100)+'%');
   }
   found.sort((a,b)=>b.score*b.area-a.score*a.area);const unique=[];
   for(const f of found){if(!unique.some(x=>Math.abs(x.time-f.time)<Math.max(2,duration*.08)&&Math.hypot(x.cx-f.cx,x.cy-f.cy)<.13))unique.push(f);if(unique.length===12)break;}
   unique.sort((a,b)=>a.time-b.time);setFaces(unique);setChosen(0);
   setScanMessage(unique.length?'识别完成，请选择目标人物':'没有识别到清晰人脸，请换一段正面清晰的视频');
  }catch(e){setError('人脸识别失败（'+stage+'）：'+readableError(e));setScanMessage('识别失败，请点击重新识别');}
  finally{
   try{await seekVideo(v,Math.min(previousTime,Math.max(0,(v.duration||1)-.05)));}catch{}
   if(wasPlaying){try{await v.play();}catch{}}
   scanLock.current=false;setScanning(false);
  }
 };
 const selectPhoto=f=>{if(!f)return;if(!f.type.startsWith('image/')){setError('请选择 JPG 或 PNG 图片');return;}setPhoto({file:f,url:URL.createObjectURL(f),name:f.name});setResult(null);setError('');};
 const generate=async()=>{
  if(!video||!photo||(engine==='face'&&!faces.length)||generating)return;
  setGenerating(true);setResult(null);setError('');setJobMessage('正在连接免费 AI 引擎…');
  const activeSpace=engine==='wan'?WAN_SPACE:SPACE;
  const activeSpaceUrl=engine==='wan'?WAN_SPACE_URL:SPACE_URL;
  try{
   const client=await Client.connect(activeSpace,{events:['status','data'],status_callback:status=>setJobMessage(status?.message||'正在唤醒云端引擎…')});
   setJobMessage('正在读取引擎接口…');
   const api=await client.view_api();
   const entry=findVideoEndpoint(api);
   if(!entry)throw new Error('当前引擎没有公开可用的视频输入与视频输出接口。');
   const [endpoint,spec]=entry;
   const targetFace=faces[chosen]?.faceIndex||1;
   const payload=engine==='wan'
    ?buildWanPayload(spec,{video,photo,handleFile})
    :buildFaceSwapPayload(spec,{video,photo,targetFace,handleFile});
   setJobMessage('视频和人物照片正在上传…');
   const job=client.submit(endpoint,payload);let outputData=null;
   for await(const message of job){
    if(message.type==='status')setJobMessage(message.message||(message.rank!==undefined?'排队中，前方还有 '+message.rank+' 个任务':'AI 正在逐帧处理视频…'));
    if(message.type==='data')outputData=message.data;
   }
   const outputUrl=findVideoUrl(outputData,activeSpaceUrl);
   if(!outputUrl)throw new Error('引擎已返回结果，但没有找到可播放的视频地址。请稍后重试。');
   setResult(outputUrl);setJobMessage('视频生成完成');
  }catch(e){setError('生成失败：'+readableError(e));setJobMessage('任务未完成');}
  finally{setGenerating(false);}
 };
 return <main className="app">
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>简单 · 直接 · 一键创作</small></div><span className="quality">AI VIDEO STUDIO</span></header>
  <section className="intro"><span>AI VIDEO STUDIO</span><h1>换一个主角，<em>保留原来的动作。</em></h1><p>上传原视频和人物照片，选择整身角色替换或人脸替换，提交云端 AI 生成。</p></section>
  <section className="engine-library">
   <div className="engine-library-head"><div><span>FREE AI ENGINES</span><h2>免费 AI 引擎中心</h2><p>按任务选择模型。标注“待接入”的引擎目前提供模型入口，不会伪装成已连通的生成服务。</p></div><span className="free-pill">免费优先</span></div>
   <div className="engine-cards">
    <article className="engine-card featured"><div className="engine-card-top"><b>Wan2.2 Animate</b><span className="engine-status pending">待接入验证</span></div><p>整身人物替换、参考人物驱动与动作迁移方向。优先作为主引擎验证。</p><a href="https://huggingface.co/alexnasa/Wan2.2-Animate-ZEROGPU" target="_blank" rel="noreferrer">打开 Hugging Face 模型 ↗</a></article>
    <article className="engine-card"><div className="engine-card-top"><b>OpenJutsu</b><span className="engine-status deploy">开源可部署</span></div><p>开源视频角色/外观替换工作流；需要独立 GPU 环境，不是免费托管 API。</p><a href="https://github.com/D3voz/openjutsu" target="_blank" rel="noreferrer">查看 GitHub 项目 ↗</a></article>
    <article className="engine-card"><div className="engine-card-top"><b>Hugging Face Spaces</b><span className="engine-status pending">共享额度</span></div><p>搜索可用的社区视频模型与 Gradio API。免费 GPU 受排队、配额和休眠限制。</p><a href="https://huggingface.co/spaces" target="_blank" rel="noreferrer">浏览免费模型空间 ↗</a></article>
    <article className="engine-card"><div className="engine-card-top"><b>Kaggle GPU</b><span className="engine-status deploy">免费计算额度</span></div><p>用于运行和验证开源模型；会话与每周 GPU 配额有限，不保证常驻在线。</p><a href="https://www.kaggle.com/code" target="_blank" rel="noreferrer">打开 Kaggle Notebooks ↗</a></article>
    <article className="engine-card connected"><div className="engine-card-top"><b>FaceSwapAll</b><span className="engine-status live">当前已接入</span></div><p>现有视频换脸接口。仅支持人脸替换，不等于整身人物替换或动作迁移。</p><a href="https://huggingface.co/spaces/dearPonie8/FaceSwapAll" target="_blank" rel="noreferrer">查看当前引擎 ↗</a></article>
   </div>
   <div className="engine-library-note">提示：只有通过真实 API 提交、取得生成文件并完成播放/分辨率检查的模型，才会标记为“已接入”。免费额度不代表无限量或持续可用。</div>
  </section>
  <section className="step"><div className="stephead"><b><i>1</i> 上传原视频</b><small>MP4 / MOV</small></div>
   {!video?<button className="uploadbox" onClick={()=>videoInput.current?.click()}><Upload/><b>点击上传视频</b><span>从 iPhone 相册选择原视频</span></button>:<div className="media"><video ref={videoEl} src={video.url} controls playsInline preload="metadata" onLoadedMetadata={()=>scan()}/><div className="mediafoot"><span>{video.file.name}</span><button onClick={()=>{setVideo(null);setFaces([]);setPhoto(null);setResult(null);setScanMessage('上传视频后自动识别人脸');if(videoInput.current)videoInput.current.value='';}}>更换视频</button></div></div>}
   <input ref={videoInput} hidden type="file" accept="video/mp4,video/quicktime,video/*" onChange={e=>selectVideo(e.target.files?.[0])}/>
  </section>
  <section className="step"><div className="stephead"><b><i>2</i> 自动识别人脸并选择目标</b><small>{faces.length?faces.length+' 个候选':''}</small></div>
   <div className="scanstate">{scanning?<><LoaderCircle className="spin"/> {scanMessage}</>:<><UserRound/> {scanMessage}</>}</div>
   {faces.length>0&&<div className="facegrid">{faces.map((f,i)=><button key={i} className={'face '+(chosen===i?'selected':'')} onClick={()=>setChosen(i)}><img src={f.url} alt={'人物候选 '+(i+1)}/><span>{chosen===i?'已选择':'人物 '+(i+1)}</span></button>)}</div>}
   {video&&!scanning&&<button className="rescan" onClick={scan}><RefreshCw size={14}/> 重新识别</button>}
  </section>
  <section className="step"><div className="stephead"><b><i>3</i> 上传替换照片</b><small>JPG / PNG</small></div>
   <input ref={photoInput} hidden type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={e=>selectPhoto(e.target.files?.[0])}/>
   {photo?<div className="photochosen"><img src={photo.url} alt="替换人物照片"/><div><b>{photo.name}</b><small>替换人物照片</small></div><button onClick={()=>{setPhoto(null);if(photoInput.current)photoInput.current.value='';}}>更换</button></div>:<button className="photobox" onClick={()=>photoInput.current?.click()}><ImagePlus/><b>点击上传新人物照片</b><span>尽量使用正面、清晰、光线充足的照片</span></button>}
  </section>
  <section className="step engine-picker">
   <div className="stephead"><b><i>4</i> 选择 AI 引擎</b><small>按生成目标选择</small></div>
   <div className="engine-picker-options">
    <button type="button" className={engine==='wan'?'active':''} onClick={()=>{setEngine('wan');setResult(null);setError('');setScanMessage(faces.length?'识别完成，请选择要替换的人脸':'视频已上传，正在识别人脸…');}}>Wan2.2 全身人物替换</button>
    <button type="button" className={engine==='face'?'active':''} onClick={()=>{setEngine('face');setResult(null);setError('');if(video&&videoEl.current?.readyState>=1)scan();}}>FaceSwapAll 人脸替换</button>
   </div>
   <p className="engine-picker-note">{engine==='wan'?'Wan2.2 使用原视频动作和参考人物照片进行角色替换；免费 Space 目前提供 Low Res / Medium Res，默认处理前 2 秒，不是 1080P。':'FaceSwapAll 只替换视频中的脸部；需要先完成人脸识别并选择目标脸。'}</p>
  </section>
  <section className="step"><div className="stephead"><b><i>5</i> AI 生成视频</b><small>云端处理</small></div>
   <button className="generate" onClick={generate} disabled={!video||!photo||(engine==='face'&&!faces.length)||generating}>{generating?<><LoaderCircle className="spin"/> {jobMessage}</>:<><Video/> 开始生成视频</>}</button>
   {generating&&<div className="scanstate"><LoaderCircle className="spin"/> {jobMessage}</div>}
   {error&&<div className="error">{error}</div>}
   <div className="enginehint"><ShieldCheck size={15}/><span>{engine==='wan'?'生成时，原视频和参考人物照片会上传至 Hugging Face Wan2.2 Animate 免费 Space；目前默认低分辨率、最多处理 2 秒，受免费 GPU 排队与额度限制。':'生成时，原视频和替换照片会上传至 Hugging Face FaceSwapAll 第三方引擎；此引擎只提供换脸，不提供整身换装。'}</span></div>
  </section>
  {result&&<section className="step"><div className="stephead"><b><i>5</i> 预览与保存</b><small><CheckCircle2 size={14}/> 已完成</small></div><video className="resultvideo" src={result} controls playsInline/><a className="download" href={result} target="_blank" rel="noopener noreferrer"><Download/> 打开生成视频并保存</a><p className="disclaimer">iPhone：打开视频后点分享按钮，选择“存储视频”即可保存到照片。</p></section>}
  <footer>AI VIDEO STUDIO <span>独立项目 · AI Face Swap</span></footer>
 </main>
}