// Additional engineering qualification for a restored test enterprise.
// Only normal UI operations can write. The original read-only API is used to
// independently compare the project before preparation, before commit and after commit.
// The two service calculations are controlled inputs, not observed business results.
import assert from 'node:assert/strict';

const publicForm='[aria-label="Самостоятельная экономика предложения"]';
const targetForm='[aria-label="Экономика нового предложения"]';
const pilot='[data-marketops-offer-pilot]';
const destination='[data-marketops-offer-direction]';
const sourcePath='/?prepareOffer=service#launch-offer';

const cases=[
 {title:'Диагностика оборудования',description:'Проверка состояния и перечень необходимых работ',
  plan:{monthlyOrders:20,availableMinutes:9600,minutesPerOrder:120,orderPriceRub:5000,orderLaborRub:1800,orderOtherRub:700,monthlyFixedRub:15000},
  spend:8000,question:'Готов ли клиент оплатить диагностику оборудования?'},
 {title:'Плановое обслуживание оборудования',description:'Регламентное обслуживание и акт выполненных работ',
  plan:{monthlyOrders:12,availableMinutes:6000,minutesPerOrder:180,orderPriceRub:8500,orderLaborRub:3200,orderOtherRub:1500,monthlyFixedRub:12000},
  spend:6000,question:'Готов ли клиент оформить заказ на плановое обслуживание?'}
];
const fields=[
 ['monthlyOrders','Оплаченных заказов в месяц'],
 ['availableMinutes','Доступное время исполнителей'],
 ['minutesPerOrder','Прямое время на заказ'],
 ['orderPriceRub','Цена заказа'],
 ['orderLaborRub','Прямой труд'],
 ['orderOtherRub','Материалы, выезд'],
 ['monthlyFixedRub','Постоянные расходы услуги']
];
const gateFields=[
 ['Деньги, которыми можно распоряжаться сейчас',60000],
 ['Резерв, который нельзя расходовать',50000],
 ['Уже принятые обязательства',0],
 ['Максимальная допустимая потеря',10000]
];
function snapshot(receipt){return receipt.data.data.snapshot;}
function sameExistingFields(before,after){
 assert.equal(after.id,before.id,'UX_NATIVE_OFFER_PROJECT_ID');
 assert.equal(after.schema,before.schema,'UX_NATIVE_OFFER_SCHEMA');
 assert.equal(after.revision,before.revision+1,'UX_NATIVE_OFFER_REVISION');
 assert.deepEqual(after.history.slice(0,-1),before.history,'UX_NATIVE_OFFER_HISTORY_PREFIX');
 const a=snapshot(before),b=snapshot(after),ap=a.enterprisePortfolio,bp=b.enterprisePortfolio;
 for(const key of ['title','question','activity','affordableLoss','managementDecision','openingProgram'])
  assert.deepEqual(b[key],a[key],'UX_NATIVE_OFFER_EXISTING_'+key.toUpperCase());
 assert.deepEqual(bp.directions,ap.directions,'UX_NATIVE_OFFER_DIRECTIONS');
 assert.deepEqual(bp.resources??[],ap.resources??[],'UX_NATIVE_OFFER_RESOURCES');
 assert.equal(bp.products.length,ap.products.length+1,'UX_NATIVE_OFFER_PRODUCT_COUNT');
 for(const product of ap.products)assert.deepEqual(bp.products.find(p=>p.id===product.id),product,'UX_NATIVE_OFFER_EXISTING_PRODUCT');
 return bp.products.filter(p=>!ap.products.some(q=>q.id===p.id));
}

export async function qualifySavedEnterpriseOffers(h){
 const {page,go,click,selectControl,setControl,labelled,text,focusWorkspace,readProject,readEvidence,confirmation,advanceRevision,workspaceId,projectTitle,mark}=h;
 const requireValue=async(label,value,scope,kind='input')=>{
  const field=await labelled(label,scope,kind);
  try{assert.equal(await field.evaluate(x=>x.value),String(value),'UX_NATIVE_OFFER_CONTROL_READBACK');}
  finally{await field.dispose();}
 };
 const prepareLabel='Подготовить сохранение изменений предприятия';
 const pendingTitle='[data-marketops-pending-business-title]';
 const describePreparation=async()=>{
  try{
   const flags=await page().evaluate(label=>{
    const portfolio=document.querySelector('#enterprise-directions');
    const control=[...(portfolio?.querySelectorAll('button')??[])].find(b=>b.textContent.trim()===label);
    const visible=node=>!!node&&node.getClientRects().length>0;
    const statuses=[...document.querySelectorAll('[role="status"],[role="alert"]')].filter(visible).map(x=>x.innerText).join('\n');
    const alerts=portfolio?[...portfolio.querySelectorAll('[role="alert"]')].filter(visible).map(x=>x.innerText).join('\n'):'';
    let pending=null;
    const raw=sessionStorage.getItem('marketops:t2:pending-project:v1');
    try{pending=raw===null?null:JSON.parse(raw);}catch{}
    const has=text=>statuses.includes(text)||alerts.includes(text);
    const main=document.querySelector('#save-business');
    return {EDITOR_ROUTE:location.pathname==='/business/',CABINET_ROUTE:location.pathname==='/workspace/',EDITOR:!!portfolio,OFFER_EDITOR:!!document.querySelector('[aria-label="Экономика нового предложения"]'),PREPARE_CONTROL:!!control,PREPARE_ENABLED:visible(control)&&!control.matches(':disabled'),MAIN_SAVE:!!main,MAIN_SAVE_ENABLED:visible(main)&&!main.matches(':disabled'),FORM_RECOVERED:!!document.querySelector('[data-marketops-restored-form]'),PENDING_PRESENT:raw!==null,PENDING_BUSINESS:pending?.version===2,PENDING_EDIT:!!pending?.edit,EDIT_CONTEXT:sessionStorage.getItem('marketops:t2:business-edit:v1')!==null,CONFIRMATION:!!document.querySelector('[data-marketops-pending-business-title]'),PORTFOLIO_INVALID:has('Пока портфель не готов к сохранению')||has('Завершите ввод продуктов'),PORTFOLIO_REVIEW:has('Проверьте восстановленный ресурсный план'),OPENING_PENDING:has('административную программу'),STRATEGY_PENDING:has('Сначала примените выбранную стратегию'),OFFER_PENDING:has('Внесите первое предложение')||has('расчёт первого предложения'),REPORT_PENDING:has('месячный отчёт'),TRANSITION_PENDING:has('вариант преобразования'),OPERATING_PENDING:has('ввод показателя, цели или заключения'),OPERATING_REJECTED:has('Решения черновика не восстановились'),MONEY_REQUIRED:has('Сначала проверьте денежный предел'),PORTFOLIO_SAVE_ERROR:!!alerts,KNOWN_HANDOFF_BLOCK:has('Сначала завершите или отмените уже подготовленное сохранение'),SNAPSHOT_INVALID:has('несогласованные исходные данные'),LEGAL_PLAN_INVALID:has('Проверьте административную программу'),LIQUIDITY_INVALID:has('Проверьте даты и суммы'),PORTFOLIO_SAVE_INVALID:has('Проверьте направления и продукты'),OPERATING_INVALID:has('Проверьте операционное решение')};
   },prepareLabel);
   for(const [key,value] of Object.entries(flags))console.log('D08_NATIVE_OFFER_PREPARE_'+key+'='+(value?1:0));
  }catch{console.log('D08_NATIVE_OFFER_PREPARE_DIAGNOSTIC=0');}
 };
 const readPrepared=()=>page().evaluate(()=>{
  const raw=sessionStorage.getItem('marketops:t2:pending-project:v1');
  try{return raw===null?null:JSON.parse(raw);}catch{return null;}
 });
 let prior=await readEvidence(workspaceId);
 assert.ok(snapshot(prior).enterprisePortfolio?.directions.some(d=>d.kind==='service'),'UX_NATIVE_OFFER_SERVICE_DIRECTION');
 const targetId=snapshot(prior).enterprisePortfolio.directions.find(d=>d.kind==='service').id;
 for(const [i,item] of cases.entries()){
  mark('UX_NATIVE_OFFER_SOURCE_'+(i+1));
  await go(sourcePath);
  await page().waitForSelector(publicForm,{visible:true});
  await selectControl('Формат предложения','service',publicForm);
  await setControl('Название предложения',item.title,publicForm);
  await setControl('Что получит покупатель',item.description,publicForm,'textarea');
  for(const [key,label] of fields)await setControl(label,String(item.plan[key]),publicForm);
  await setControl('Какой вопрос должна решить первая проверка?',item.question,pilot,'textarea');
  for(const [label,value] of gateFields)await setControl(label,String(value),pilot);
  await setControl('Расходы именно на первую проверку',String(item.spend),pilot);
  await text('Проверка укладывается в указанный денежный предел');
  await click('Подготовить расчёт к переносу',publicForm);
  await page().waitForSelector('[data-marketops-standalone-ready]',{visible:true});
  const transfer='[data-marketops-standalone-ready] a[href="/workspace/?launch=offer&offerKind=service#/domain"]';
  await page().waitForSelector(transfer,{visible:true});
  mark('UX_NATIVE_OFFER_CHOOSE_ENTERPRISE_'+(i+1));
  const [transferResponse]=await Promise.all([page().waitForNavigation({waitUntil:'domcontentloaded'}),page().click(transfer)]);
  assert.equal(transferResponse?.status(),200,'UX_NATIVE_OFFER_TRANSFER_RESPONSE');
  assert.equal(new URL(page().url()).pathname,'/workspace/','UX_NATIVE_OFFER_TRANSFER_ROUTE');
  await page().waitForSelector('[data-marketops-launch-offer]',{visible:true});
  await focusWorkspace(workspaceId);
  await click(projectTitle,'[aria-label="Список бизнес-проектов"]');
  assert.deepEqual(await readEvidence(workspaceId),prior,'UX_NATIVE_OFFER_SOURCE_NOT_A_WRITE');
  await confirmation('Подготовить новое предложение в этом предприятии',true,
   ()=>page().click('[data-marketops-new-offer]:not(:disabled)'),
   ()=>page().waitForSelector(destination,{visible:true}));
  const selected=new URL(page().url());
  assert.equal(selected.searchParams.get('offer'),'1','UX_NATIVE_OFFER_DESTINATION_MODE');
  assert.equal(selected.searchParams.get('offerKind'),'service','UX_NATIVE_OFFER_DESTINATION_KIND');
  mark('UX_NATIVE_OFFER_EXPLICIT_COPY_'+(i+1));
  const direction=snapshot(prior).enterprisePortfolio.directions.find(d=>d.id===targetId);
  const button=await page().waitForFunction(title=>[...document.querySelectorAll('[data-marketops-offer-direction] button')].find(b=>!b.disabled&&b.textContent.includes('Рассчитать предложение')&&b.parentElement?.querySelector('span')?.textContent.startsWith(title+' · '))||null,{},direction.title);
  try{assert.ok(button.asElement(),'UX_NATIVE_OFFER_DIRECTION_BUTTON');await button.asElement().click();}finally{await button.dispose();}
  await page().waitForSelector(targetForm,{visible:true});
  await requireValue('Название предложения','',targetForm);
  await page().waitForSelector('[data-marketops-copy-standalone-offer]',{visible:true});
  await click('Использовать отдельный расчёт','[data-marketops-copy-standalone-offer]');
  await requireValue('Название предложения',item.title,targetForm);
  await requireValue('Что получит покупатель',item.description,targetForm,'textarea');
  for(const [key,label] of fields)await requireValue(label,item.plan[key],targetForm);
  for(const [key,value] of Object.entries(snapshot(prior).affordableLoss.inputs)){
   const control=await page().waitForSelector('input[name="'+key+'"]');
   try{assert.equal(await control.evaluate(x=>x.value),String(value),'UX_NATIVE_OFFER_PILOT_ISOLATION');}finally{await control.dispose();}
  }
  await click('Внести продукт и ресурсы в бизнес-проект',targetForm);
  mark('UX_NATIVE_OFFER_APPLIED_'+(i+1));
  await page().waitForFunction(title=>{
   const root=document.querySelector('#enterprise-directions');
   return !!root&&!root.querySelector('[aria-label="Экономика нового предложения"]')&&
    [...root.querySelectorAll('button')].some(b=>b.querySelector('span')?.textContent.trim()===title);
  },{},item.title);
  assert.deepEqual(await readEvidence(workspaceId),prior,'UX_NATIVE_OFFER_APPLY_NOT_A_WRITE');
  try{
   mark('UX_NATIVE_OFFER_PREPARE_MONEY_'+(i+1));
   // The original product deliberately invalidates the money calculation when
   // a recovered editor mounts. Follow that visible requirement only when
   // the restored form is explicitly reported and no calculated save exists.
   if(await page().$('[data-marketops-restored-form]')&&!await page().$('#save-business')){
    for(const [key,value] of Object.entries(snapshot(prior).affordableLoss.inputs)){
     const input=await page().waitForSelector('input[name="'+key+'"]',{visible:true});
     try{assert.equal(await input.evaluate(x=>x.value),String(value),'UX_NATIVE_OFFER_RECOVERED_MONEY');}finally{await input.dispose();}
    }
    await click('Проверить предел','#marketops-business-money');
    await page().waitForSelector('#save-business',{visible:true});
    console.log('D08_NATIVE_OFFER_RECHECK_RECOVERED_MONEY_'+(i+1)+'=PASS');
   }
   mark('UX_NATIVE_OFFER_PREPARE_CONTROL_'+(i+1));
   const save=await page().waitForFunction(label=>{
    return [...(document.querySelector('#enterprise-directions')?.querySelectorAll('button')??[])].find(b=>b.textContent.trim()===label&&!b.matches(':disabled')&&b.getClientRects().length>0)||null;
   },{},prepareLabel);
   try{
    assert.ok(save.asElement(),'UX_NATIVE_OFFER_PREPARE_VISIBLE');
    assert.equal(await readPrepared(),null,'UX_NATIVE_OFFER_PREPARE_NO_PREEXISTING_INTENT');
    mark('UX_NATIVE_OFFER_PREPARE_NAVIGATION_'+(i+1));
    const [response]=await Promise.all([page().waitForNavigation({waitUntil:'domcontentloaded',timeout:30000}),save.asElement().click()]);
    assert.equal(response?.status(),200,'UX_NATIVE_OFFER_PREPARE_RESPONSE');
   }finally{await save.dispose();}
   mark('UX_NATIVE_OFFER_PREPARE_HANDOFF_'+(i+1));
   assert.equal(new URL(page().url()).pathname,'/workspace/','UX_NATIVE_OFFER_PREPARE_CABINET');
   const prepared=await readPrepared();
   assert.equal(prepared?.version,2,'UX_NATIVE_OFFER_PREPARE_INTENT');
   assert.deepEqual(prepared.edit,{workspace_id:workspaceId,object_id:prior.id,base_revision:prior.revision},'UX_NATIVE_OFFER_PREPARE_EDIT_IDENTITY');
   assert.deepEqual(prepared.project.affordableLoss,snapshot(prior).affordableLoss,'UX_NATIVE_OFFER_PREPARE_RESERVE');
   const preparedProducts=prepared.project.enterprisePortfolio?.products??[];
   const oldProducts=snapshot(prior).enterprisePortfolio.products;
   assert.equal(preparedProducts.length,oldProducts.length+1,'UX_NATIVE_OFFER_PREPARE_PRODUCT_COUNT');
   for(const old of oldProducts)assert.deepEqual(preparedProducts.find(p=>p.id===old.id),old,'UX_NATIVE_OFFER_PREPARE_EXISTING_PRODUCT');
   const newProduct=preparedProducts.find(p=>!oldProducts.some(old=>old.id===p.id));
   assert.equal(newProduct?.title,item.title,'UX_NATIVE_OFFER_PREPARE_TITLE');
   assert.deepEqual(newProduct?.plan,item.plan,'UX_NATIVE_OFFER_PREPARE_PLAN');
   mark('UX_NATIVE_OFFER_PREPARE_CONFIRMATION_'+(i+1));
   await page().waitForSelector(pendingTitle,{visible:true});
   assert.equal(await page().$eval(pendingTitle,x=>x.textContent),projectTitle,'UX_NATIVE_OFFER_PREPARE_PROJECT_TITLE');
   await text('Бизнес-проект для подтверждения');
   mark('UX_NATIVE_OFFER_PREPARE_WORKSPACE_'+(i+1));
   await focusWorkspace(workspaceId);
   assert.deepEqual(await readEvidence(workspaceId),prior,'UX_NATIVE_OFFER_PREPARE_NOT_A_WRITE');
   console.log('D08_NATIVE_OFFER_PREPARED_'+(i+1)+'=PASS');
  }catch(error){await describePreparation();throw error;}
  mark('UX_NATIVE_OFFER_COMMIT_'+(i+1));
  await click('Подтвердить сохранение проекта');
  await text('Бизнес-проект сохранён Kernel');
  advanceRevision();
  await readProject(workspaceId);
  const next=await readEvidence(workspaceId),added=sameExistingFields(prior,next);
  assert.equal(added.length,1,'UX_NATIVE_OFFER_NEW_PRODUCT');
  assert.equal(added[0].directionId,targetId,'UX_NATIVE_OFFER_DIRECTION_ID');
  assert.equal(added[0].title,item.title,'UX_NATIVE_OFFER_TITLE');
  assert.equal(added[0].stage,'PREPARING','UX_NATIVE_OFFER_PLANNED_NOT_ACTUAL');
  assert.deepEqual(added[0].plan,item.plan,'UX_NATIVE_OFFER_SAVED_PLAN');
  assert.equal(snapshot(next).actualRevenueRub,null,'UX_NATIVE_OFFER_NOT_ACTUAL_REVENUE');
  assert.equal(snapshot(next).sourceDomainsConnected,false,'UX_NATIVE_OFFER_NO_EXTERNAL_EXECUTION');
  prior=next;
  mark('UX_NATIVE_OFFER_SOURCE_RETAINED_'+(i+1));
  await go(sourcePath);
  await page().waitForSelector(publicForm,{visible:true});
  await requireValue('Название предложения',item.title,publicForm);
  for(const [key,label] of fields)await requireValue(label,item.plan[key],publicForm);
  await requireValue('Расходы именно на первую проверку',item.spend,pilot);
  await requireValue('Какой вопрос должна решить первая проверка?',item.question,pilot,'textarea');
  await readProject(workspaceId);
  assert.deepEqual(await readEvidence(workspaceId),prior,'UX_NATIVE_OFFER_SOURCE_REOPEN_NOT_A_WRITE');
  console.log('D08_NATIVE_OFFER_COMMITTED_'+(i+1)+'=PASS');
 }
 return prior;
}
