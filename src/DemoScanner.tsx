import {useEffect,useRef,useState} from "react"
import jsQR from "jsqr"
import {Camera,ImagePlus} from "lucide-react"

export function demoPaymentUrl(text:string){
  const url=new URL(text.trim(),location.origin)
  if(url.origin!==location.origin||!/^\/demo-pay\/[a-f0-9]{24}$/.test(url.pathname)||!/^[0-9]+$/.test(url.searchParams.get("amount")||"")||url.searchParams.get("currency")!=="PHP"||!/^[a-f0-9]{64}$/.test(new URLSearchParams(url.hash.slice(1)).get("token")||""))throw new Error("This is not a demo payment QR from this BreakBite address.")
  return url.href
}
export default function DemoScanner(){
  const [active,setActive]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("")
  const [link,setLink]=useState("")
  const video=useRef<HTMLVideoElement>(null),fileInput=useRef<HTMLInputElement>(null),cameraInput=useRef<HTMLInputElement>(null)
  const stream=useRef<MediaStream|null>(null),run=useRef(0)
  function stop(){run.current++;stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;setActive(false);setBusy(false)}
  useEffect(()=>()=>{run.current++;stream.current?.getTracks().forEach(track=>track.stop())},[])
  function found(text:string){const url=demoPaymentUrl(text);stop();setLink(url);setError("");location.assign(url)}
  function decode(source:CanvasImageSource,width:number,height:number){
    const scale=Math.min(1,1500/Math.max(width,height)),canvas=document.createElement("canvas")
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale))
    const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)return null
    context.drawImage(source,0,0,canvas.width,canvas.height)
    return jsQR(context.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:"attemptBoth"})?.data
  }
  useEffect(()=>{
    if(!active||!video.current||!stream.current)return
    video.current.srcObject=stream.current
    void video.current.play().catch(()=>{stop();setError("Could not start camera playback. Upload a QR image instead.")})
    const current=run.current
    const timer=setInterval(()=>{
      const source=video.current
      if(current!==run.current||!source?.videoWidth)return
      try{const text=decode(source,source.videoWidth,source.videoHeight);if(text)found(text)}catch(err){stop();setError((err as Error).message)}
    },250)
    return()=>clearInterval(timer)
  },[active])
  async function openCamera(){
    setError("");setLink("")
    if(!isSecureContext||!navigator.mediaDevices?.getUserMedia){cameraInput.current?.click();return}
    const current=++run.current;setBusy(true)
    try{const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});if(current!==run.current){media.getTracks().forEach(track=>track.stop());return}stream.current=media;setActive(true)}
    catch{if(current===run.current)setError("Camera unavailable or permission denied. Upload a QR image instead.")}
    finally{if(current===run.current)setBusy(false)}
  }
  async function readFile(file?:File){
    if(!file)return
    stop();const current=run.current;setError("");setLink("")
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>8*1024*1024){setError("Choose a JPG, PNG or WebP QR image up to 8 MB.");return}
    setBusy(true);const url=URL.createObjectURL(file)
    try{const image=new Image();await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("Could not open the image."));image.src=url});if(current!==run.current)return;const text=decode(image,image.naturalWidth,image.naturalHeight);if(!text)throw new Error("No QR code found. Use the downloaded demo QR image.");found(text)}
    catch(err){if(current===run.current)setError((err as Error).message)}finally{URL.revokeObjectURL(url);if(current===run.current)setBusy(false)}
  }
  return <main className="demo-wallet-page"><div className="demo-wallet-card"><span className="demo-badge">Test mode</span><h1>Scan demo payment QR</h1>
    <input ref={fileInput} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Upload demo QR image" onChange={event=>{const file=event.target.files?.[0];event.target.value="";void readFile(file)}}/>
    <input ref={cameraInput} type="file" hidden capture="environment" accept="image/jpeg,image/png,image/webp" aria-label="Take demo QR photo" onChange={event=>{const file=event.target.files?.[0];event.target.value="";void readFile(file)}}/>
    <div className="teacher-id-actions"><button className="primary" disabled={busy||active} onClick={()=>void openCamera()}><Camera size={17}/>Scan with camera</button><button className="secondary" disabled={busy} onClick={()=>fileInput.current?.click()}><ImagePlus size={17}/>Upload QR image</button></div>
    {(busy||active)&&<button className="secondary" onClick={stop}>Stop scanner</button>}{busy&&<p role="status">Reading demo QR…</p>}
    {active&&<video className="demo-scanner-video" ref={video} autoPlay muted playsInline aria-label="Demo QR scanner camera"/>}
    {error&&<p className="error" role="alert">{error}</p>}
    {link&&<div className="demo-success"><p>QR detected. Opening the amount and payment confirmation…</p><a className="primary full" href={link}>Open payment page</a></div>}
    <a className="back-link" href="/">Back to BreakBite</a>
  </div></main>
}
