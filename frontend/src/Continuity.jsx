import React,{useState,useEffect} from 'react';
import './continuity.css';
const endpoint='/api/continuity/';
async function request(plan){
  const csrf=document.cookie.split('; ').find(s=>s.startsWith('csrftoken='))?.substring(10);
  const res=await fetch(endpoint+(plan?'confirm/':''),{cache:'no-store',credentials:'same-origin',...(plan?{method:'POST',headers:{'Content-Type':'application/json',...(csrf?{'X-CSRFToken':decodeURIComponent(csrf)}:{})},body:JSON.stringify(plan)}:{})});
  const data=await res.json();
  if(!res.ok) throw Object.assign(new Error(data.message||data.detail||'The continuity service is unavailable.'),{status:res.status,data});
  return data;
}
export default function Continuity({online}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function refresh(){
    if(!online)return;
    setBusy(true);
    try{setData(await request());setMessage('')}catch(err){setMessage(err.message)}finally{setBusy(false)}
  }
  useEffect(()=>{void refresh()},[online]);
  async function confirm(){
    if(!online||busy||!data||data.committedPlan)return;
    setBusy(true);
    try{
      const final=await request({version:data.version,planId:data.plans.optimized.id});
      setData(old=>({...old,...final}));setMessage(final.duplicate?'This demo plan was already confirmed.':'Demo plan confirmed. No rooms booked or notifications sent.');
    }catch(err){
      if(err.status===409){
        try{setData(await request());setMessage('The scenario changed. Review the latest plan before confirming.')}
        catch{setMessage('The scenario changed. Refresh to review the latest plan.');setData(null)}
      }else setMessage(err.message);
    }finally{setBusy(false)}
  }
  return <main data-testid="continuity" className="continuity"><div className="ct-title"><div className="eyebrow">SEPARATE DEMO SCENARIO</div><h1>Class continuity</h1><p>Keep classes running when campus rooms are unavailable.</p></div>
  {!online&&<p className="warning">Continuity confirmation requires an online connection. Repair reports can still be saved offline.</p>}
  {message&&<p role="status" className="feedback">{message}</p>}
  {!data&&<button className="secondary" onClick={refresh} disabled={!online||busy}>{busy?'Loading scenario…':'Refresh scenario'}</button>}
  {data&&<><section className="ct-scenario"><div className="eyebrow">ACTIVE DISRUPTION · {data.scenario.slot}</div><h2>{data.scenario.title}</h2><p>{data.scenario.description}</p><div className="ct-sessions">{data.scenario.sessions.map(s=><div key={s.id}><strong>{s.title}</strong><small>{s.size} students · {s.stepFree?'step-free required':'standard access'} · {Array.isArray(s.equipment)?s.equipment.join(', ')||'no equipment required':s.equipment}</small></div>)}</div></section>
  <div className="ct-plans">{[['greedy','Nearest-first','Assigns each class its closest eligible unused room in order.'],['optimized','Optimized plan','Places as many classes as possible, then minimizes total walking distance.']].map(([key,title,desc])=>{const plan=data.plans[key];return <section key={key} className={'card ct-plan '+(key==='optimized'?'ct-optimized':'')}><div className="eyebrow">{key==='greedy'?'BASELINE':'RECOMMENDED'}</div><h2>{title}</h2><p>{desc}</p><strong className="ct-score"><span data-testid={key+'-count'}>{plan.accommodated}</span> / {data.scenario.sessions.length} classes placed</strong><small>{plan.totalDistanceMetres} m total walking distance for placed classes</small><ul>{plan.assignments.map(a=><li key={a.sessionId}><strong>{data.scenario.sessions.find(s=>s.id===a.sessionId)?.title||a.sessionId}</strong><span>{data.scenario.rooms.find(r=>r.id===a.roomId)?.name||a.roomId} · {a.distanceMetres} m</span></li>)}{plan.unassignedSessionIds.map(id=><li key={id} className="ct-unplaced"><strong>{data.scenario.sessions.find(s=>s.id===id)?.title||id}</strong><span>No room assigned</span></li>)}</ul></section>})}</div>
  <p className="ct-why"><strong>Why the recommendation changes:</strong> Central Hall is the only eligible room for the Systems lecture, so moving the Design workshop to Design Studio keeps both classes running.</p>
  <section className="card ct-criteria"><h2>Why rooms qualify or fail</h2><div className="ct-room-groups">{data.scenario.sessions.map(s=><section key={s.id}><h3>{s.title}</h3><ul>{data.matrix.filter(row=>row.sessionId===s.id).map(row=><li key={row.roomId}><strong>{data.scenario.rooms.find(r=>r.id===row.roomId)?.name||row.roomId}</strong><small>{row.eligible?'Eligible · '+row.distanceMetres+' m':row.reasons.join(' · ')}</small></li>)}</ul></section>)}</div></section>
  <section className="card ct-confirm"><div><h2>{data.committedPlan?'Demo plan confirmed':'Confirm the optimized plan'}</h2><p>No real rooms are booked and nobody is notified.</p></div>{data.committedPlan?<span className="pill ct-confirmed" data-testid="committed-plan">Confirmed · {data.committedPlan.accommodated} classes placed</span>:<button type="button" data-testid="confirm-plan" onClick={confirm} disabled={!online||busy}>{busy?'Working…':'Confirm demo plan'}</button>}</section></>}
  </main>;
}
