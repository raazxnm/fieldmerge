import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {get,put,remove,queue,api} from './store';
import './style.css';
import Continuity from './Continuity';

const requested=new URLSearchParams(location.search).get('device');
const device=['tech-a','tech-b'].includes(requested)?requested:'tech-a';
const actor=device==='tech-a'?'Technician A':'Technician B';
const labels={open:'Open',fixed:'Fixed',still_broken:'Still broken',needs_review:'Conflict'};
const label=x=>labels[x]||x||'Open';
const qkey=id=>device+':q:'+id;
const isConflict=t=>Boolean(t?.conflictIds?.length)||t?.status==='needs_review';
const eventPath=id=>encodeURIComponent(id)+'/events/';

function App(){
  const [tickets,st]=useState([]),[active,sa]=useState(''),[pending,sp]=useState([]);
  const [sim,ss]=useState(sessionStorage.getItem('fm-offline:'+device)==='1'),[net,sn]=useState(navigator.onLine);
  const [ready,sready]=useState(false),[server,sserver]=useState(null),[busy,sb]=useState(false);
  const [msg,sm]=useState('Loading saved workspace…'),[status,sstatus]=useState('fixed'),[note,snote]=useState('');
  const [resolution,sresolution]=useState('still_broken'),[reason,sreason]=useState(''),[stale,sstale]=useState(false);
  const ticket=tickets.find(t=>String(t.id)===active)||tickets[0];
  const state=useRef({tickets:[],sim,net}),syncing=useRef(false),cacheWrites=useRef(Promise.resolve());
  const reviewed=useRef(null);
  state.current.sim=sim;state.current.net=net;
  const online=net&&!sim;

  function accept(list, replace=false){
    const existing=new Map(state.current.tickets.map(t=>[String(t.id),t]));
    const map=replace?new Map():existing;
    for(const t of list.filter(Boolean)){
      const prev=existing.get(String(t.id));
      map.set(String(t.id),!prev||Number(t.version)>=Number(prev.version)?t:prev);
    }
    const next=[...map.values()];state.current.tickets=next;st(next);
    cacheWrites.current=cacheWrites.current.catch(()=>{}).then(()=>put(device+':snapshot',next))
      .catch(()=>sm('Unable to save the ticket snapshot on this device.'));
  }
  async function refresh(){
    if(state.current.sim||!state.current.net)return false;
    try{const json=await api();accept(json.tickets,true);sserver(true);return true}
    catch(e){sserver(false);sm(e.message+'. Showing the last saved snapshot.');return false}
  }
  async function sync(reload=true,quiet=false){
    if(syncing.current||state.current.sim||!state.current.net)return;
    syncing.current=true;if(!quiet)sb(true);
    try{
      const all=await queue(device);
      for(const item of all){
        if(state.current.sim||!state.current.net)break;
        const {ticketId,saved,...body}=item;
        const result=await api(eventPath(ticketId),body);
        accept([result.ticket]);await remove(qkey(item.id));sp(await queue(device));sserver(true);
      }
      if(reload&&await refresh()&&(all.length||!quiet))
        sm(all.length?'Sync complete. The latest audit trail is shown.':'Workspace up to date.');
    }catch(e){sserver(!!e.status);sm('Sync paused. Reports remain saved on this device. '+e.message)}
    finally{syncing.current=false;if(!quiet)sb(false)}
  }
  useEffect(()=>{
    let current=true;
    Promise.all([get(device+':snapshot'),queue(device)]).then(([cached,items])=>{
      if(!current)return;if(cached)accept(cached);sp(items);sready(true);
      sm('Saved workspace loaded.');
    }).catch(e=>{if(current){sready(true);sm('Local storage is unavailable. '+e.message)}});
    const update=()=>sn(navigator.onLine);
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return()=>{current=false;window.removeEventListener('online',update);window.removeEventListener('offline',update)};
  },[]);
  useEffect(()=>{
    if(!ready||!online)return;
    void sync();
    const interval=setInterval(()=>void sync(true,true),5000);
    return()=>clearInterval(interval);
  },[ready,online]);
  useEffect(()=>{snote('');sreason('');sstale(false);reviewed.current=null},[ticket?.id]);

  function toggle(){
    const value=!sim;sessionStorage.setItem('fm-offline:'+device,value?'1':'0');
    state.current.sim=value;ss(value);
    sm(value?'Demo offline. Reports will be stored here first.':'Reconnecting and checking your saved reports…');
  }
  async function report(e){
    e.preventDefault();if(!ticket||!note.trim())return;
    try{
      const id=crypto.randomUUID();
      await put(qkey(id),{id,actor,kind:'report',status,note:note.trim(),
        baseVersion:ticket.version,ticketId:ticket.id,saved:Date.now()});
      sp(await queue(device));snote('');
      sm(online?'Saved locally; syncing now.':'Report saved offline. Reconnect to sync.');
      if(online)void sync();
    }catch(e){sm('Report not saved: '+e.message)}
  }
  async function resolve(e){
    e.preventDefault();if(!ticket||!isConflict(ticket)||!online||stale||!reason.trim()||busy)return;
    sb(true);
    try{
      const id=crypto.randomUUID();
      const response=await api(eventPath(ticket.id),{id,actor:'Supervisor',kind:'resolution',
        status:resolution,note:reason.trim(),baseVersion:reviewed.current??ticket.version});
      accept([response.ticket]);sreason('');reviewed.current=null;
      sm('Resolution saved and added to the audit trail.');
    }catch(e){
      if(e.data?.error==='stale_resolution'){sstale(true);sm('The ticket changed. Refresh latest, review the new history, then submit again.')}
      else sm('Resolution not confirmed: '+e.message);
    }finally{sb(false)}
  }
  async function manual(){
    if(await refresh()){
      sstale(false);reviewed.current=null;sreason('');
      sm('Latest version loaded. Review the history before resolving.');
    }
  }
  const choices=<><option value="fixed">Fixed</option><option value="still_broken">Still broken</option><option value="open">Open</option></>;
  const changes=[...(ticket?.events||[])].sort((a,b)=>a.version-b.version);
  const ticketPending=pending.filter(e=>String(e.ticketId)===String(ticket?.id));
  const reviewing=ticket&&isConflict(ticket);
  const [desk,setDesk]=useState(new URLSearchParams(location.search).get('view')==='continuity'?'continuity':'repair');
  function showDesk(next){
    const url=new URL(location.href);
    if(next==='continuity')url.searchParams.set('view','continuity');
    else url.searchParams.delete('view');
    history.replaceState(null,'',url);
    setDesk(next);
  }

  return <>
    <header className="top">
      <div className="brand"><span className="mark" aria-hidden="true">⇄</span><div><strong>FieldMerge</strong><small>CAMPUS MAINTENANCE</small></div></div>
      <div className="devices"><span data-testid="device" className="pill">{actor}</span><a href="/?device=tech-a" target="_blank" rel="noreferrer">Open Tech A</a><a href="/?device=tech-b" target="_blank" rel="noreferrer">Open Tech B</a></div>
    </header>
    <div className="connection">
      <div><span className={online&&server!==false?'dot green':'dot orange'}></span><strong> {sim?'Demo offline':!net?'Network offline':server===false?'Server unavailable':'Connected mode'}</strong>
      <small>Browser network: {net?'online':'offline'} · Demo: {sim?'offline':'connected'}</small></div>
      <div className="sync-actions"><span className="pill"><strong data-testid="queue-count">{pending.length}</strong> queued</span><button type="button" className="secondary" onClick={toggle}>{sim?'Reconnect & sync':'Go offline'}</button></div>
    </div>
    <nav className="desk-nav" aria-label="Workspace views"><button type="button" className="secondary" aria-pressed={desk==='repair'} onClick={()=>showDesk('repair')}>Repair Desk</button><button type="button" className="secondary" aria-pressed={desk==='continuity'} onClick={()=>showDesk('continuity')}>Class continuity</button></nav>
    {desk==='continuity'?<Continuity online={online}/>:<div className="layout">
      <aside aria-label="Ticket list"><div className="eyebrow">WORK ORDER QUEUE</div><h2>Campus tickets</h2>
        <p>Choose a ticket to review or report its condition.</p>
        <div className="tickets">{tickets.map(t=><button key={t.id} className="ticket" type="button" aria-current={ticket?.id===t.id?'true':undefined} onClick={()=>sa(String(t.id))}>
          <strong>{t.title}</strong><small>{t.location} · v{t.version}</small>
          <span className={'pill '+(isConflict(t)?'warn':'')}>{isConflict(t)?'Conflict':label(t.status)}</span>
        </button>)}</div>
        <div className="demo-note"><strong>Try the two-device demo</strong><p>Open Tech A and Tech B. Go offline on both, file different reports on the same ticket, then reconnect one at a time.</p><small>Fictional records only. Demo profiles are not sign-ins.</small></div>
      </aside>
      <main><div className="eyebrow">FIELD OPERATIONS</div>
        {!ticket?<h1>{ready?'No cached tickets yet':'Loading tickets…'}</h1>:<>
          <div className="heading"><div><h1>{ticket.title}</h1><div className="location">{ticket.location} <span>·</span> Server version {ticket.version}</div></div>
            <div className={'pill '+(reviewing?'warn':'')} data-testid="ticket-status">{reviewing?'Conflict':label(ticket.status)}</div>
          </div>
          <p className="description">{ticket.description}</p>
          {ticket.id==='fm-av-201'&&<button type="button" className="ct-outage" onClick={()=>showDesk('continuity')}>See room options for this AV outage</button>}
          {reviewing&&<div className="warning" data-testid="conflict"><strong>Conflicting reports need review</strong><span>Both reports are preserved below. A supervisor must resolve them explicitly.</span></div>}
          <div className="cards">
            <section className="card" aria-labelledby="report-title"><div className="eyebrow">01 / TECHNICIAN</div>
              <h2 id="report-title">File a field report</h2><p>Saved on this device before it is sent.</p>
              <form onSubmit={report}><label>Reported condition<select data-testid="report-status" value={status} onChange={e=>sstatus(e.target.value)}>{choices}</select></label>
                <label>Report note<textarea data-testid="report-note" value={note} onChange={e=>snote(e.target.value)} placeholder="Add what you observed" required maxLength={500}/></label>
                <button type="submit">Save report</button></form>
            </section>
            <section className="card" aria-labelledby="resolution-title"><div className="eyebrow">02 / SUPERVISOR</div>
              <h2 id="resolution-title">Resolve ticket</h2><p>{reviewing?'Review both reports before deciding.':'Available when reports conflict.'}</p>
              <form onSubmit={resolve}>
                <label>Resolution condition<select data-testid="resolution-status" value={resolution} onChange={e=>sresolution(e.target.value)}>{choices}</select></label>
                <label>Resolution note (required)<textarea data-testid="resolution-note" value={reason} onChange={e=>{if(reviewed.current===null)reviewed.current=ticket.version;sreason(e.target.value)}} required maxLength={500} placeholder="Explain the decision"/></label>
                <div className="actions"><button type="submit" disabled={!reviewing||!online||stale||busy||!reason.trim()}>Save resolution</button><button type="button" className="secondary" onClick={manual} disabled={!online}>Refresh latest</button></div>
                {!online&&<small>Reconnect to submit a supervisor resolution.</small>}
              </form>
            </section>
          </div>
          <section className="card timeline" aria-labelledby="audit-title"><div className="eyebrow">03 / VERSION HISTORY</div>
            <h2 id="audit-title">Audit timeline</h2><ol aria-label="Recorded changes" data-testid="timeline">
              {changes.map(ev=><li key={ev.id}><div><strong>{ev.actor}</strong> <span>{ev.kind} · {label(ev.status)}</span></div><small>Base v{ev.baseVersion} → recorded v{ev.version} · current v{ticket.version}</small>{ev.note&&<p>{ev.note}</p>}</li>)}
              {ticketPending.map(ev=><li key={ev.id} className="queued"><div><strong>{ev.actor}</strong> · {label(ev.status)} · <strong>Queued on this device</strong></div><small>Base v{ev.baseVersion} · awaiting sync</small>{ev.note&&<p>{ev.note}</p>}</li>)}
            </ol>{!changes.length&&!ticketPending.length&&<p>No reports yet.</p>}
          </section>
        </>}
        <p className="feedback" role="status">{msg}</p>
      </main>
    </div>}
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);
if(import.meta.env.PROD&&'serviceWorker'in navigator)
  navigator.serviceWorker.register('/sw.js').catch(e=>console.warn('Offline shell registration failed:',e));
