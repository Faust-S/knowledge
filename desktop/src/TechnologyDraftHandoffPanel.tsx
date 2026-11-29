import {useLayoutEffect,useRef,useState,type ChangeEvent} from 'react';
import {readLocalTechnologyPreview,type ProductPreview} from '../../modules/activity-base-anonymizer/technology-product.mjs';
import {ProductPresidioReviewPanel} from './ProductPresidioReviewPanel';
import {TechnologyReleasePanel} from './TechnologyReleasePanel';

// Reopen the existing local preview. No native owner selection, model run,
// persisted authority, alternate Store or Exchange operation occurs here.
export function TechnologyDraftHandoffPanel(){
 const file=useRef<HTMLInputElement>(null),generation=useRef(0);
 const [preview,setPreview]=useState<ProductPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useLayoutEffect(()=>()=>{generation.current++;},[]);
 function clear(){generation.current++;setPreview(null);setBusy(false);setError('');}
 async function load(e:ChangeEvent<HTMLInputElement>){
  const f=e.target.files?.[0];e.target.value='';if(!f)return;
  clear();const token=++generation.current;setBusy(true);
  try{
   if(!f.size||f.size>2*1024*1024+4096)throw Error('limit');
   const raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));
   const value=await readLocalTechnologyPreview(raw);
   if(token===generation.current)setPreview(value);
  }catch{if(token===generation.current)setError('Нужен неизменённый локальный черновик технологии Activity. Пакет .iwxa, исходная выборка и заключение о проверке не подходят.');}
  finally{if(token===generation.current)setBusy(false);}
 }
 return <section className="activity-domain-group">
  <div className="activity-v7-actions">
   <input ref={file} type="file" accept=".json,application/json" className="visually-hidden" aria-label="Открыть локальный черновик технологии" onChange={load}/>
   <button className="activity-v7-primary" disabled={busy} onClick={()=>file.current?.click()}>Открыть локальный черновик технологии</button>
   <button onClick={clear}>Закрыть черновик</button>
  </div>
  {busy?<p role="status">Сверяется содержимое редакции…</p>:null}
  {error?<p role="alert" className="activity-v7-note hold">{error}</p>:null}
  {preview?<div key={preview.product_sha256} className="activity-domain-group">
   <h3>{preview.object_data.title}</h3>
   <p>{preview.object_data.target==='PERSONAL_AGENT_TASK_PROMPT'?'Личная технология':'Производственная технология'}. Восстановлено точное предметное содержимое.</p>
   <p>Исходная история, права и результаты прежних проверок не переносятся. Загрузите проверки именно этой редакции и проверьте содержимое. Выпуск выполняет только исходный владелец.</p>
   <ProductPresidioReviewPanel product={preview} onRevision={setPreview}/>
   <TechnologyReleasePanel product={preview}/>
  </div>:null}
 </section>;
}
