import { useEffect, useRef, useState } from 'react';
import { isDemo, request } from './api';
import { autoStart, resumeStep } from './training';

type Status = { first: boolean; step: number };
export function useTraining(ready:boolean,initial:number|null|undefined) {
  const [start,setStart] = useState<number|null>(null);
  const [restart,setRestart] = useState(0);
  const [progress,setProgress] = useState(0);
  const [warning,setWarning] = useState(false);
  const pending = useRef(Promise.resolve());
  const manual = useRef(false);
  const claim = useRef<Promise<Status> | null>(null);
  useEffect(()=>{
    if(!ready || isDemo || manual.current)return;
    if(!autoStart(initial)){setProgress(resumeStep(initial));return;}
    let active=true;
    claim.current ??= request<Status>('training','POST',{action:'begin'});
    claim.current.then(result=>{
      if(!active || manual.current)return;
      setProgress(resumeStep(result.step));
      if(result.first)setStart(0);
    }).catch(()=>{if(active)setWarning(true);});
    return ()=>{active=false;};
  },[ready,initial]);
  function save(step:number) {
    setProgress(resumeStep(step));
    if(!ready || isDemo || initial===undefined)return;
    // Keep requests in order if several tasks are completed in quick succession.
    pending.current = pending.current.then(async()=>{
      await request('training','POST',{action:'save',step});
      setWarning(false);
    }).catch(()=>setWarning(true));
  }
  function launch(fromStart=false) {
    manual.current=true;
    setRestart(request=>fromStart ? request+1 : 0);
    setStart(fromStart ? 0 : progress);
  }
  function exit(step:number) {setStart(null);save(step);}
  return {progress,start,restart,warning,launch,save,exit};
}
