import React,{useRef,useState} from 'react';
import {FaceDetector,FilesetResolver} from '@mediapipe/tasks-vision';
import {Upload,UserRound,ImagePlus,WandSparkles,Download,LoaderCircle,RefreshCw,CheckCircle2,Video,ExternalLink} from 'lucide-react';

let detectorTask;
async function detector(){
 if(!detectorTask){
  detectorTask=(async()=>{
   const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
   return FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.55});
  })();
 }
 try{return await detectorTask;}
 catch(error){detectorTask=null;throw error;}
}
function readableError(error){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 if(error&&typeof error==='object'&&typeof error.message==='string'&&error.message)return error.message;
 return '浏览器未能加载识别模型或视频数据。请检查网络连接后重试；如果仍失败，请更换网络再扫描。';
}
export default function App(){
 const videoInput=useRef(null),photoInput=useRef(null),videoEl=useRef(null);
 const [video,setVideo]=useState(null),[faces,setFaces]=useState([]),[chosen,setChosen]=useState(0),[photo,setPhoto]=useState(null);
 const [scanning,setScanning]=useState(false),[scanMessage,setScanMessage]=useState('上传视频后自动识别人脸'),[generating,setGenerating]=useState(false),[result,setResult]=useState(null),[error,setError]=useState('');
 const selectVideo=f=>{if(!f)return;setVideo({file:f,url:URL.createObjectURL(f)});setFaces([]);setPhoto(null);setResult(null);setError('');setScanMessage('视频已上传，准备识别人脸…');};
 const scan=async()=>{
  if(!videoEl.current)return;setScanning(true);setFaces([]);setError('');setScanMessage('正在加载识别模型…');
  try{
   const d=await detector(),v=videoEl.current;
   if(v.readyState<2)await new Promise((resolve,reject)=>{
    const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(new Error('视频读取失败，请重新上传视频'));};
    const timer=setTimeout(()=>{cleanup();reject(new Error('视频加载超时，请重新选择视频或检查 Safari 播放权限'));},15000);
    const cleanup=()=>{clearTimeout(timer);v.removeEventListener('loadeddata',done);v.removeEventListener('error',fail);};
    v.addEventListener('loadeddata',done,{once:true});v.addEventListener('error',fail,{once:true});
   });
   const duration=v.duration;if(!Number.isFinite(duration)||duration<=0)throw Error('无法读取视频时长');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   canvas.width=Math.min(960,v.videoWidth);canvas.height=Math.round(canvas.width*v.videoHeight/v.videoWidth);
   const samples=Math.min(80,Math.max(1,Math.ceil(duration/1.2))),found=[];
   for(let i=0;i<samples;i++){
    const sec=samples===1?0:duration*i/samples;
    await new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;v.removeEventListener('seeked',finish);resolve();};v.addEventListener('seeked',finish,{once:true});v.currentTime=sec;setTimeout(finish,1800);});
    ctx.drawImage(v,0,0,canvas.width,canvas.height);
    const detections=d.detect(canvas).detections||[];
    for(const item of detections){
     const b=item.boundingBox;if(!b||b.width*b.height<canvas.width*canvas.height*.002)continue;
     const pad=Math.max(b.width,b.height)*.22,x=Math.max(0,b.originX-pad),y=Math.max(0,b.originY-pad),w=Math.min(canvas.width-x,b.width+pad*2),h=Math.min(canvas.height-y,b.height+pad*2);
     const side=Math.max(w,h),sx=Math.max(0,Math.min(canvas.width-side,x-(side-w)/2)),sy=Math.max(0,Math.min(canvas.height-side,y-(side-h)/2));
     const out=document.createElement('canvas');out.width=180;out.height=180;
     out.getContext('2d').drawImage(canvas,sx,sy,Math.min(side,canvas.width-sx),Math.min(side,canvas.height-sy),0,0,180,180);
     found.push({url:out.toDataURL('image/jpeg',.88),time:sec,score:item.categories?.[0]?.score||0,area:b.width*b.height,cx:(b.originX+b.width/2)/canvas.width,cy:(b.originY+b.height/2)/canvas.height});
    }
    setScanMessage('正在识别… '+Math.round((i+1)/samples*100)+'%');
   }
   found.sort((a,b)=>b.score*b.area-a.score*a.area);
   const unique=[];
   for(const f of found){if(!unique.some(x=>Math.abs(x.time-f.time)<Math.max(2,duration*.08)&&Math.hypot(x.cx-f.cx,x.cy-f.cy)<.13))unique.push(f);if(unique.length===12)break;}
   unique.sort((a,b)=>a.time-b.time);setFaces(unique);setChosen(0);setScanMessage(unique.length?'识别完成，请选择要替换的人脸':'没有识别到清晰人脸，请换一段正面清晰的视频');
  }catch(e){setError('人脸识别失败：'+readableError(e));setScanMessage('识别失败，请点击重新识别');}
  finally{setScanning(false);}
 };
 const selectPhoto=f=>{if(f)setPhoto({file:f,url:URL.createObjectURL(f),name:f.name});};
 const freeEngineUrl='https://dearponie8-faceswapall.hf.space/?__theme=system';
 const generate=()=>{
  window.open(freeEngineUrl,'_blank','noopener,noreferrer');
  setError('已打开免费云端换脸引擎。由于第三方网站与本项目相互隔离，请在新页面重新上传原视频和人物照片；生成完成后可下载 MP4。');
 };
 return <main className="app">
  <header><div className="brandmark">✦</div><div className="brandname">AI VIDEO STUDIO<small>简单 · 直接 · 一键创作</small></div><span className="quality">1080P</span></header>
  <section className="intro"><span>AI FACE REPLACEMENT</span><h1>换一个主角，<em>保留原来的动作。</em></h1><p>只需上传视频和一张照片，剩下的交给 AI。</p></section>
  <section className="step"><div className="stephead"><b><i>1</i> 上传视频</b><small>MP4 / MOV</small></div>
   {!video?<button className="uploadbox" onClick={()=>videoInput.current?.click()}><Upload/><b>点击上传视频</b><span>从 iPhone 相册选择原视频</span></button>:<div className="media"><video ref={videoEl} src={video.url} controls playsInline onLoadedMetadata={scan}/><div className="mediafoot"><span>{video.file.name}</span><button onClick={()=>{setVideo(null);setFaces([]);setPhoto(null);}}>更换视频</button></div></div>}
   <input ref={videoInput} hidden type="file" accept="video/*" onChange={e=>selectVideo(e.target.files?.[0])}/>
  </section>
  <section className="step"><div className="stephead"><b><i>2</i> 自动识别人脸</b><small>{faces.length?faces.length+' 个候选':''}</small></div>
   <div className="scanstate">{scanning?<><LoaderCircle className="spin"/> {scanMessage}</>:<><UserRound/> {scanMessage}</>}</div>
   {faces.length>0&&<div className="facegrid">{faces.map((f,i)=><button key={i} className={'face '+(chosen===i?'selected':'')} onClick={()=>setChosen(i)}><img src={f.url}/><span>{chosen===i?'已选择':'人物 '+(i+1)}</span></button>)}</div>}
   {video&&!scanning&&<button className="rescan" onClick={scan}><RefreshCw size={14}/> 重新识别</button>}
  </section>
  <section className="step"><div className="stephead"><b><i>3</i> 上传替换照片</b><small>JPG / PNG</small></div>
   <input ref={photoInput} hidden type="file" accept="image/*" onChange={e=>selectPhoto(e.target.files?.[0])}/>
   {photo?<div className="photochosen"><img src={photo.url}/><div><b>{photo.name}</b><small>替换人物照片</small></div><button onClick={()=>setPhoto(null)}>更换</button></div>:<button className="photobox" onClick={()=>photoInput.current?.click()}><ImagePlus/><b>点击上传新人物照片</b><span>尽量使用正面、清晰、光线充足的照片</span></button>}
  </section>
  <section className="step"><div className="stephead"><b><i>4</i> 生成视频</b><small>默认 1080P</small></div>
   <button className="generate" onClick={generate}><ExternalLink/> 使用免费云端 AI 引擎</button>
   {error&&<div className="error">{error}</div>}
   <p className="disclaimer">免费引擎由 Hugging Face 社区 Space 提供。上传的视频和照片会发送到第三方服务处理；免费额度、排队和服务可用性由该 Space 运营者决定。</p>
  </section>
  {result&&<section className="step"><div className="stephead"><b><i>5</i> 保存视频</b><small><CheckCircle2 size={14}/> 已完成</small></div><video className="resultvideo" src={result} controls playsInline/><a className="download" href={result} download><Download/> 保存视频</a></section>}
  <footer>AI VIDEO STUDIO <span>独立项目</span></footer>
 </main>
}