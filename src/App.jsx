import React,{useEffect,useRef,useState} from 'react';
import {FaceDetector,FilesetResolver} from '@mediapipe/tasks-vision';
import {Upload,UserRound,ImagePlus,Download,LoaderCircle,RefreshCw,CheckCircle2,Video,ExternalLink,ShieldCheck} from 'lucide-react';

let detectorTask;
async function detector(){
 if(!detectorTask){
  detectorTask=(async()=>{
   const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
   return FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.55});
  })();
 }
 try{return await detectorTask;}catch(error){detectorTask=null;throw error;}
}
function readableError(error){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 if(error&&typeof error==='object'&&typeof error.message==='string'&&error.message)return error.message;
 return '浏览器未能加载识别模型或视频数据。请检查网络后重试。';
}
function seekVideo(video,seconds){
 return new Promise((resolve,reject)=>{
  if(video.readyState>=2&&Math.abs(video.currentTime-seconds)<.025){resolve();return;}
  let timer;
  const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
  const done=()=>{cleanup();resolve();};
  const fail=()=>{cleanup();reject(new Error('视频定位失败，请重新上传或转换视频格式'));};
  timer=setTimeout(()=>{cleanup();reject(new Error('视频定位超时，请缩短视频或重新上传'));},5000);
  video.addEventListener('seeked',done,{once:true});
  video.addEventListener('error',fail,{once:true});
  try{video.currentTime=seconds;}catch(error){cleanup();reject(error);}
 });
}
export default function App(){
 const videoInput=useRef(null),photoInput=useRef(null),videoEl=useRef(null);
 const [video,setVideo]=useState(null),[faces,setFaces]=useState([]),[chosen,setChosen]=useState(0),[photo,setPhoto]=useState(null);
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后自动识别人脸'),[result,setResult]=useState(null),[error,setError]=useState('');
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
   v.pause();
   const d=await detector();
   if(v.readyState<2)await new Promise((resolve,reject)=>{
    let timer;
    const cleanup=()=>{clearTimeout(timer);v.removeEventListener('loadeddata',done);v.removeEventListener('error',fail);};
    const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(new Error('视频读取失败，请重新上传视频'));};
    timer=setTimeout(()=>{cleanup();reject(new Error('视频加载超时，请检查 Safari 播放权限或重新选择视频'));},20000);
    v.addEventListener('loadeddata',done,{once:true});v.addEventListener('error',fail,{once:true});
   });
   const duration=v.duration;
   if(!Number.isFinite(duration)||duration<=0||!v.videoWidth||!v.videoHeight)throw Error('无法读取视频时长或画面尺寸');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   canvas.width=Math.min(960,v.videoWidth);canvas.height=Math.max(1,Math.round(canvas.width*v.videoHeight/v.videoWidth));
   const samples=Math.min(60,Math.max(1,Math.ceil(duration/1.5))),found=[];
   for(let i=0;i<samples;i++){
    const sec=samples===1?0:Math.min(duration-.05,duration*i/samples);
    await seekVideo(v,Math.max(0,sec));
    ctx.drawImage(v,0,0,canvas.width,canvas.height);
    const detections=d.detect(canvas).detections||[];
    for(const item of detections){
     const b=item.boundingBox;if(!b||b.width*b.height<canvas.width*canvas.height*.002)continue;
     const pad=Math.max(b.width,b.height)*.22,x=Math.max(0,b.originX-pad),y=Math.max(0,b.originY-pad),w=Math.min(canvas.width-x,b.width+pad*2),h=Math.min(canvas.height-y,b.height+pad*2);
     const side=Math.max(w,h),sx=Math.max(0,Math.min(canvas.width-side,x-(side-w)/2)),sy=Math.max(0,Math.min(canvas.height-side,y-(side-h)/2));
     const out=document.createElement('canvas');out.width=180;out.height=180;
     out.getContext('2d').drawImage(canvas,sx,sy,Math.min(side,canvas.width-sx),Math.min(side,canvas.height-sy),0,0,180,180);
     found.push({url:out.toDataURL('image/jpeg',.86),time:sec,score:item.categories?.[0]?.score||0,area:b.width*b.height,cx:(b.originX+b.width/2)/canvas.width,cy:(b.originY+b.height/2)/canvas.height});
    }
    setScanMessage('正在识别… '+Math.round((i+1)/samples*100)+'%');
   }
   found.sort((a,b)=>b.score*b.area-a.score*a.area);
   const unique=[];
   for(const f of found){if(!unique.some(x=>Math.abs(x.time-f.time)<Math.max(2,duration*.08)&&Math.hypot(x.cx-f.cx,x.cy-f.cy)<.13))unique.push(f);if(unique.length===12)break;}
   unique.sort((a,b)=>a.time-b.time);setFaces(unique);setChosen(0);
   setScanMessage(unique.length?'识别完成，请选择要替换的人脸':'没有识别到清晰人脸，请换一段正面清晰的视频');
  }catch(e){setError('人脸识别失败：'+readableError(e));setScanMessage('识别失败，请点击重新识别');}
  finally{
   try{await seekVideo(v,Math.min(previousTime,Math.max(0,(v.duration||1)-.05)));}catch{}
   if(wasPlaying){try{await v.play();}catch{}}
   setScanning(false);
  }
 };
 const selectPhoto=f=>{if(!f)return;if(!f.type.startsWith('image/')){setError('请选择 JPG 或 PNG 图片');return;}setPhoto({file:f,url:URL.createObjectURL(f),name:f.name});setError('');};
 const freeEngineUrl='https://dearponie8-faceswapall.hf.space/?__theme=system';
 const generate=()=>{
  if(!video||!photo||!faces.length){setError('请先上传视频、完成识别人脸，并上传替换照片。');return;}
  const opened=window.open(freeEngineUrl,'_blank','noopener,noreferrer');
  if(!opened){setError('浏览器拦截了新页面，请允许弹出窗口后重试。');return;}
  setError('第三方引擎已打开。出于浏览器隐私与跨站安全限制，需要在新页面重新上传原视频和人物照片，并选择 Video Swapping。本站识别的人脸不会自动传过去。');
 };
 return <main className="app">
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>简单 · 直接 · 一键创作</small></div><span className="quality">1080P</span></header>
  <section className="intro"><span>AI FACE REPLACEMENT</span><h1>换一个主角，<em>保留原来的动作。</em></h1><p>上传原视频和人物照片，先识别人脸，再进入云端 AI 引擎处理。</p></section>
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
  <section className="step"><div className="stephead"><b><i>4</i> 云端 AI 处理</b><small>第三方免费引擎</small></div>
   <button className="generate" onClick={generate} disabled={!video||!faces.length||!photo}><ExternalLink/> 打开免费云端 AI 引擎</button>
   <div className="enginehint"><ShieldCheck size={15}/><span>当前网站负责视频预览与人脸定位。进入第三方引擎后，需要重新上传视频和照片，选择 <b>Video Swapping</b>，处理完成后在对方页面下载结果。</span></div>
   {error&&<div className="error">{error}</div>}
   <p className="disclaimer">免费服务可能排队、限额或暂时不可用。视频和照片会发送至第三方 Hugging Face Space 处理；请只上传你有权使用且获得相关人员同意的素材。</p>
  </section>
  <footer>AI VIDEO STUDIO <span>独立项目 · Face Swap</span></footer>
 </main>
}