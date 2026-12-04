import React,{useEffect,useRef,useState} from 'react';
import {Client,handle_file} from '@gradio/client';
import {FaceDetector,FilesetResolver} from '@mediapipe/tasks-vision';
import {Upload,UserRound,ImagePlus,Download,LoaderCircle,RefreshCw,CheckCircle2,Video,ShieldCheck} from 'lucide-react';

const SPACE='dearPonie8/FaceSwapAll';
const SPACE_URL='https://dearponie8-faceswapall.hf.space';
let detectorTask,gradioClientTask;
async function detector(){
 if(!detectorTask){
  detectorTask=(async()=>{
   const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
   return FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.55});
  })();
 }
 try{return await detectorTask;}catch(error){detectorTask=null;throw error;}
}
async function gradioClient(onStatus){
 if(!gradioClientTask){
  gradioClientTask=Client.connect(SPACE,{status_callback:onStatus});
 }
 try{return await gradioClientTask;}catch(error){gradioClientTask=null;throw error;}
}
function readableError(error){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 if(error&&typeof error==='object'&&typeof error.message==='string'&&error.message)return error.message;
 return '操作未能完成，请检查网络后重试。';
}
function seekVideo(video,seconds){
 return new Promise((resolve,reject)=>{
  if(video.readyState>=2&&Math.abs(video.currentTime-seconds)<.025){resolve();return;}
  let timer;
  const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
  const done=()=>{cleanup();resolve();};
  const fail=()=>{cleanup();reject(new Error('视频定位失败，请重新上传或转换视频格式'));};
  timer=setTimeout(()=>{cleanup();reject(new Error('视频定位超时，请缩短视频或重新上传'));},5000);
  video.addEventListener('seeked',done,{once:true});video.addEventListener('error',fail,{once:true});
  try{video.currentTime=seconds;}catch(error){cleanup();reject(error);}
 });
}
function endpointList(api){
 const named=Object.entries(api?.named_endpoints||{});
 const unnamed=Object.entries(api?.unnamed_endpoints||{});
 return [...named,...unnamed];
}
function parameterDescription(p){
 return [p?.component,p?.label,p?.type,p?.python_type].filter(Boolean).join(' ').toLowerCase();
}
function findVideoEndpoint(api){
 return endpointList(api).find(([,spec])=>{
  const params=spec?.parameters||[],returns=spec?.returns||[];
  const hasImage=params.some(p=>/image/.test(parameterDescription(p)));
  const hasVideo=params.some(p=>/video/.test(parameterDescription(p)));
  const returnsVideo=returns.some(p=>/video|file/.test(parameterDescription(p)));
  return hasImage&&hasVideo&&returnsVideo;
 });
}
function findVideoUrl(value){
 if(!value)return null;
 if(typeof value==='string')return /\.(mp4|mov|webm)(\?|$)/i.test(value)||value.includes('/gradio_api/file=')?value:null;
 if(Array.isArray(value)){for(const item of value){const found=findVideoUrl(item);if(found)return found;}return null;}
 if(typeof value==='object'){
  if(typeof value.url==='string'&&value.url)return value.url.startsWith('/')?SPACE_URL+value.url:value.url;
  if(typeof value.path==='string'&&/\.(mp4|mov|webm)$/i.test(value.path))return value.path.startsWith('/')?SPACE_URL+'/gradio_api/file='+encodeURIComponent(value.path):value.path;
  for(const child of Object.values(value)){const found=findVideoUrl(child);if(found)return found;}
 }
 return null;
}
export default function App(){
 const videoInput=useRef(null),photoInput=useRef(null),videoEl=useRef(null);
 const [video,setVideo]=useState(null),[faces,setFaces]=useState([]),[chosen,setChosen]=useState(0),[photo,setPhoto]=useState(null);
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后自动识别人脸');
 const [generating,setGenerating]=useState(false),[jobMessage,setJobMessage]=useState('等待开始'),[result,setResult]=useState(null),[error,setError]=useState('');
 useEffect(()=>()=>{if(video?.url)URL.revokeObjectURL(video.url);},[video?.url]);
 useEffect(()=>()=>{if(photo?.url)URL.revokeObjectURL(photo.url);},[photo?.url]);
 const selectVideo=f=>{
  if(!f)return;
  if(!f.type.startsWith('video/')){setError('请选择视频文件');return;}
  setVideo({file:f,url:URL.createObjectURL(f)});setFaces([]);setChosen(0);setPhoto(null);setResult(null);setError('');setScanMessage('视频已上传，准备识别人脸…');
 };
 const scan=async()=>{
  const v=videoEl.current;if(!v||scanning)return;
  setScanning(true);setFaces([]);setError('');setScanMessage('正在加载识别模型…');
  const previousTime=v.currentTime,wasPlaying=!v.paused;
  try{
   v.pause();const d=await detector();
   if(v.readyState<2)await new Promise((resolve,reject)=>{
    let timer;const cleanup=()=>{clearTimeout(timer);v.removeEventListener('loadeddata',done);v.removeEventListener('error',fail);};
    const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(new Error('视频读取失败，请重新上传视频'));};
    timer=setTimeout(()=>{cleanup();reject(new Error('视频加载超时，请检查 Safari 播放权限或重新选择视频'));},20000);
    v.addEventListener('loadeddata',done,{once:true});v.addEventListener('error',fail,{once:true});
   });
   const duration=v.duration;if(!Number.isFinite(duration)||duration<=0||!v.videoWidth||!v.videoHeight)throw Error('无法读取视频时长或画面尺寸');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   canvas.width=Math.min(960,v.videoWidth);canvas.height=Math.max(1,Math.round(canvas.width*v.videoHeight/v.videoWidth));
   const samples=Math.min(60,Math.max(1,Math.ceil(duration/1.5))),found=[];
   for(let i=0;i<samples;i++){
    const sec=samples===1?0:Math.min(duration-.05,duration*i/samples);await seekVideo(v,Math.max(0,sec));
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
  }catch(e){setError('人脸识别失败：'+readableError(e));setScanMessage('识别失败，请点击重新识别');}
  finally{
   try{await seekVideo(v,Math.min(previousTime,Math.max(0,(v.duration||1)-.05)));}catch{}
   if(wasPlaying){try{await v.play();}catch{}}
   setScanning(false);
  }
 };
 const selectPhoto=f=>{if(!f)return;if(!f.type.startsWith('image/')){setError('请选择 JPG 或 PNG 图片');return;}setPhoto({file:f,url:URL.createObjectURL(f),name:f.name});setResult(null);setError('');};
 const generate=async()=>{
  if(!video||!photo||!faces.length||generating)return;
  setGenerating(true);setResult(null);setError('');setJobMessage('正在连接免费 AI 引擎…');
  try{
   const client=await gradioClient(status=>setJobMessage(status?.message||'正在唤醒云端引擎…'));
   setJobMessage('正在读取引擎接口…');
   const api=await client.view_api();
   const entry=findVideoEndpoint(api);
   if(!entry)throw new Error('第三方引擎当前没有公开可用的视频换脸接口。请稍后重试，或使用引擎网页。');
   const [endpoint,spec]=entry;
   const targetFace=faces[chosen]?.faceIndex||1;
   const payload=(spec.parameters||[]).map(p=>{
    const d=parameterDescription(p);
    if(/video/.test(d))return handle_file(video.file);
    if(/image/.test(d))return handle_file(photo.file);
    if(/number|slider/.test(d)){
     const label=(p.label||'').toLowerCase();
     return /destination|target/.test(label)?targetFace:1;
    }
    if(/checkbox/.test(d)){
     const label=(p.label||'').toLowerCase();
     if(label.includes('add audio from original video'))return true;
     if(label.includes('delete video_frames'))return true;
     return p.parameter_default??false;
    }
    if(p.parameter_default!==undefined)return p.parameter_default;
    throw new Error('引擎接口包含暂不支持的输入项：'+(p.label||p.component||'未知参数'));
   });
   setJobMessage('视频和照片正在上传…');
   const job=client.submit(endpoint,payload);let outputData=null;
   for await(const message of job){
    if(message.type==='status')setJobMessage(message.message|| (message.rank!==undefined?'排队中，前方还有 '+message.rank+' 个任务':'AI 正在逐帧处理视频…'));
    if(message.type==='data')outputData=message.data;
   }
   const outputUrl=findVideoUrl(outputData);
   if(!outputUrl)throw new Error('引擎已返回结果，但没有找到可播放的视频文件。请稍后重试。');
   setResult(outputUrl);setJobMessage('视频生成完成');
  }catch(e){setError('生成失败：'+readableError(e));setJobMessage('任务未完成');}
  finally{setGenerating(false);}
 };
 return <main className="app">
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>简单 · 直接 · 一键创作</small></div><span className="quality">AI FACE SWAP</span></header>
  <section className="intro"><span>AI VIDEO STUDIO</span><h1>换一个主角，<em>保留原来的动作。</em></h1><p>上传原视频和人物照片，自动识别人脸，直接提交云端 AI 生成。</p></section>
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
  <section className="step"><div className="stephead"><b><i>2</i> 自动识别人脸</b><small>{faces.length?faces.length+' 个候选':''}</small></div>
   <div className="scanstate">{scanning?<><LoaderCircle className="spin"/> {scanMessage}</>:<><UserRound/> {scanMessage}</>}</div>
   {faces.length>0&&<div className="facegrid">{faces.map((f,i)=><button key={i} className={'face '+(chosen===i?'selected':'')} onClick={()=>setChosen(i)}><img src={f.url} alt={'人物候选 '+(i+1)}/><span>{chosen===i?'已选择':'人物 '+(i+1)}</span></button>)}</div>}
   {video&&!scanning&&<button className="rescan" onClick={scan}><RefreshCw size={14}/> 重新识别</button>}
  </section>
  <section className="step"><div className="stephead"><b><i>3</i> 上传替换照片</b><small>JPG / PNG</small></div>
   <input ref={photoInput} hidden type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={e=>selectPhoto(e.target.files?.[0])}/>
   {photo?<div className="photochosen"><img src={photo.url} alt="替换人物照片"/><div><b>{photo.name}</b><small>替换人物照片</small></div><button onClick={()=>{setPhoto(null);if(photoInput.current)photoInput.current.value='';}}>更换</button></div>:<button className="photobox" onClick={()=>photoInput.current?.click()}><ImagePlus/><b>点击上传新人物照片</b><span>尽量使用正面、清晰、光线充足的照片</span></button>}
  </section>
  <section className="step"><div className="stephead"><b><i>4</i> AI 生成视频</b><small>云端处理</small></div>
   <button className="generate" onClick={generate} disabled={!video||!faces.length||!photo||generating}>{generating?<><LoaderCircle className="spin"/> {jobMessage}</>:<><Video/> 开始生成视频</>}</button>
   {generating&&<div className="scanstate"><LoaderCircle className="spin"/> {jobMessage}</div>}
   {error&&<div className="error">{error}</div>}
   <div className="enginehint"><ShieldCheck size={15}/><span>生成时，原视频和替换照片会直接上传至 Hugging Face 的第三方 FaceSwapAll 引擎。免费 Space 可能休眠、排队或限额；此引擎只提供换脸，不提供整身换装。</span></div>
  </section>
  {result&&<section className="step"><div className="stephead"><b><i>5</i> 预览与保存</b><small><CheckCircle2 size={14}/> 已完成</small></div><video className="resultvideo" src={result} controls playsInline/><a className="download" href={result} target="_blank" rel="noopener noreferrer"><Download/> 打开生成视频并保存</a><p className="disclaimer">iPhone：打开视频后点分享按钮，选择“存储视频”即可保存到照片。</p></section>}
  <footer>AI VIDEO STUDIO <span>独立项目 · AI Face Swap</span></footer>
 </main>
}