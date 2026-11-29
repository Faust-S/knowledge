import {reviewTechnologyTextChange} from './technology-product-revision.mjs';
// Conservative candidate comparison, NOT a semantic equivalence engine.
// All original wordings are retained by callers. Only an explicit review
// may adopt a shared wording when source texts differ. Do not stem arbitrary
// nouns, reorder tokens, strip negation, qualifiers, numbers or units.
const actions=[
 ['проверить','проверьте'],
 ['уточнить','уточните'],
 ['сохранить','сохраните'],
 ['настроить','настройте'],
 ['отрегулировать','отрегулируйте'],
 ['повторить','повторите'],
 ['измерить','измерьте'],
 ['разделить','разделите'],
 ['отделить','отделите'],
 ['указать','укажите'],
 ['зафиксировать','зафиксируйте'],
 ['сопоставить','сопоставьте'],
 ['выделить','выделите'],
 ['учесть','учтите'],
 ['check','verify'],
];
const aliases=new Map(actions.flatMap(([base,...forms])=>[base,...forms].map(word=>[word,base])));
export function practicalWordingKey(value){
 if(typeof value!=='string')throw new TypeError('PRACTICAL_WORDING_TEXT');
 // Keep internal whitespace and punctuation, case of unknown terms, and
 // the exact numbers/operators. A final period after a letter is ordinary
 // sentence punctuation; a period after a number is not normalized.
 const source=value.normalize('NFC').trim().replace(/(\p{L})\.$/u,'$1');
 return source.replace(/[\p{L}\p{M}\p{N}_]+/gu,word=>aliases.get(word.toLocaleLowerCase('ru-RU'))??word);
}

// Find possible shared practice among nonidentical wordings. This is a
// bounded review aid, not automatic merging or a model-quality score.
const actionWords=new Set([...aliases.values(),'keep','confirm','separate','identify','ensure','use','include','list','avoid','compare',
 'require','record','preserve','distinguish','remember','считать','учитывать','разделять','отделять','фиксировать','помнить']);
const ignored=new Set('и а но или в на у по к с из за для о об от до при перед после если не без the a an to for of in on at and or but before after if not without'.split(' '));
const tokens=v=>new Set((practicalWordingKey(v).toLocaleLowerCase('ru-RU').match(/[\p{L}\p{M}\p{N}_]+/gu)??[])
 .filter(w=>w.length>=2&&!ignored.has(w)));
const common=(a,b)=>[...a].filter(x=>b.has(x)).sort();
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function compareText(a,b,requireAction){
 const x=tokens(a),y=tokens(b),shared=common(x,y);
 if(requireAction&&!shared.some(w=>actionWords.has(w)))return null;
 if(shared.filter(w=>!actionWords.has(w)).length<2||shared.length*2<new Set([...x,...y]).size)return null;
 if(reviewTechnologyTextChange(a,b).changed_markers.length)return null;
 // Equal marker words do not mean equal predicates: "если материал
 // сухой" and "если материал влажный" must not become one common rule.
 if(JSON.stringify(explicitConditionFragments(a))!==JSON.stringify(explicitConditionFragments(b)))return null;
 return shared;
}
/** Each input has stable id, exact comparison partition and source text
 * sections. Caller decides whether two items have distinct observations.
 * Return non-transitive pairs and preserve both complete original texts. */
export function compareRelatedPracticalWordings(rows,{actionSection=0}={}){
 if(!Array.isArray(rows)||!Number.isSafeInteger(actionSection)||actionSection<0)throw new TypeError('PRACTICAL_WORDING_INPUT');
 if(rows.length>160)return {pairs:[],limited:true};
 const sorted=[...rows].sort((a,b)=>cmp(a.id,b.id)),pairs=[];
 for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
  const a=sorted[i],b=sorted[j];
  if(a.partition!==b.partition||a.sections.length!==b.sections.length||a.sections.length<=actionSection||
    a.sections.every((v,k)=>practicalWordingKey(v)===practicalWordingKey(b.sections[k])))continue;
  const evidence=new Set([...a.observations,...b.observations]);
  if(evidence.size<2||!a.observations.some(v=>!b.observations.includes(v))&&!b.observations.some(v=>!a.observations.includes(v)))continue;
  const shared=[];
  for(let k=0;k<a.sections.length;k++){
   // Exact sections need no lexical heuristic except the action anchor.
   const left=a.sections[k],right=b.sections[k];
   const terms=k!==actionSection&&practicalWordingKey(left)===practicalWordingKey(right)?
    [...tokens(left)].sort():compareText(left,right,k===actionSection);
   if(!terms){shared.length=0;break;}
   shared.push(...terms);
  }
  if(shared.length)pairs.push({left_id:a.id,right_id:b.id,shared_terms:[...new Set(shared)].sort(),distinct_observations:evidence.size});
 }
 pairs.sort((a,b)=>b.distinct_observations-a.distinct_observations||b.shared_terms.length-a.shared_terms.length||cmp(a.left_id,b.left_id)||cmp(a.right_id,b.right_id));
 return {pairs:pairs.slice(0,64),limited:pairs.length>64};
}

// Preserve complete explicit source instructions; never convert a report of
// uncertainty or an unrecognized fragment into a normative requirement.
const directive=/^(?:(?:keep|check|confirm|verify|separate|identify|do not|don't|never|ensure|use|include|list|avoid|compare|require|record|preserve|distinguish|remember)(?:\s|$)|(?:проверить|проверьте|уточнить|уточните|сохранить|сохраните|сохранять|сохраняйте|учитывать|учтите|учитывайте|разделять|разделить|разделите|разделяйте|отделять|отделить|отделите|не\s+(?:менять|изменять|переносить|копировать|считать|смешивать|утверждать|придумывать|удалять|допускать|заменять|публиковать|выполнять|использовать|пропускать|игнорировать|повторять|нарушать|отправлять|отсылать|передавать|раскрывать|разглашать|сообщать|предоставлять|загружать|сохранять|оплачивать|списывать|подписывать|подтверждать|запускать|принимать|согласовывать)|исключить|исключайте|указать|укажите|сопоставить|сопоставьте|сопоставляйте|фиксировать|зафиксировать|зафиксируйте|фиксируйте|выделить|выделите|выделяйте|помнить|учесть|настроить|настройте|отрегулировать|отрегулируйте|повторить|повторите|измерить|измерьте)(?:\s|$))/iu;
// Retain the entire explicit condition, not just the action after it.
// Exact fragments are a conservative comparison aid. No predicate
// equivalence, natural-language inference or new normative facts.
const conditionLead=/^(?:если|когда|перед|после|до|при|пока|в случае|при условии|только если|if|when|before|after|until|unless|while|in case of|provided that|only if)(?=\s)/iu;
const conditionalWords=/(?<![\p{L}\p{N}_])(?:в случае|при условии|только если|only if|in case of|provided that|если|когда|перед|после|до|при|пока|без|кроме|только|иначе|if|when|before|after|until|unless|while|without|except|only|otherwise)(?![\p{L}\p{N}_])/giu;
const fragmentEnd=/(?:[,;:!?]|\.(?!\d)|\r?\n)/u;
function explicitConditionFragments(value){
 return [...value.matchAll(conditionalWords)].map(m=>{
  const tail=value.slice(m.index),end=tail.search(fragmentEnd);
  const event=eventLead.exec(tail);
  const boundary=event&&directive.test(tail.slice(event[0].length))?event[0].length:end;
  return practicalWordingKey(boundary<0?tail:tail.slice(0,boundary)).toLocaleLowerCase('ru-RU').replace(/\s+/g,' ');
 });
}
// A comma/colon is an explicit boundary. Also recognize a bounded set
// of common Russian event-led directives without a comma. Do not search
// arbitrary narrative for an embedded infinitive ("решили проверить").
const eventLead=/^(?:перед|после|до|при)\s+(?:запуском|запуска|запуске|оплатой|оплаты|оплате|отправкой|отправки|отправке|проверкой|проверки|проверке|приёмкой|приёмки|приёмке|приемкой|приемки|приемке|измерением|измерения|измерении|переналадкой|переналадки|переналадке|сборкой|сборки|сборке|резкой|резки|резке|выдачей|выдачи|выдаче|подписанием|подписания|подписании|началом|начала|начале|завершением|завершения|завершении)(?:\s+(?:станка|оборудования|операции|работы|работ|партии|заказа|детали|изделия|договора|документов|документа|контроля|процесса)){0,2}\s+/iu;
function conditionalDirective(line){
 if(!conditionLead.test(line))return false;
 const boundary=line.search(/[,;]/u);
 if(boundary>=0&&directive.test(line.slice(boundary+1).trim()))return true;
 const colon=line.indexOf(':');
 if(colon>=0&&directive.test(line.slice(colon+1).trim()))return true;
 const lead=eventLead.exec(line);
 return !!lead&&directive.test(line.slice(lead[0].length));
}
const cleanLine=line=>line.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/,'').trim();
// A condition heading may govern several following lines. Do not lose it
// by extracting those actions individually. Keep the original block for
// deliberate review, ending at a blank line or the end of the note.
export function reviewPracticalInstructions(value){
 if(typeof value!=='string')throw new TypeError('PRACTICAL_WORDING_TEXT');
 const instructions=[],condition_blocks=[];
 let block=null;
 const flush=()=>{
  if(block&&block.lines.length>1&&block.hasDirective)condition_blocks.push(block.lines.join('\n'));
  block=null;
 };
 for(const raw of value.split(/\r?\n/)){
  const line=cleanLine(raw);
  if(!line){flush();continue;}
  if(block){
   // Even a nested condition may depend on its enclosing heading.
   // Keep the block intact until the next blank line.
   block.lines.push(raw.trimEnd());block.hasDirective ||= directive.test(line)||conditionalDirective(line);continue;
  }
  if(conditionLead.test(line)&&line.endsWith(':')&&!conditionalDirective(line)){
   block={lines:[raw.trimEnd()],hasDirective:false};continue;
  }
  if(line.length>=6&&line.length<=1000&&(directive.test(line)||conditionalDirective(line)))instructions.push(line);
 }
 flush();
 return {instructions,condition_blocks};
}
export function explicitPracticalInstructions(value){
 return reviewPracticalInstructions(value).instructions;
}
