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
  await page().click(transfer);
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
  await page().waitForFunction(title=>document.querySelector('#enterprise-directions')?.innerText.includes(title),{},item.title);
  mark('UX_NATIVE_OFFER_PREPARE_'+(i+1));
  await click('Подготовить сохранение изменений предприятия','#enterprise-directions');
  await text('Бизнес-проект для подтверждения');
  await focusWorkspace(workspaceId);
  assert.deepEqual(await readEvidence(workspaceId),prior,'UX_NATIVE_OFFER_PREPARE_NOT_A_WRITE');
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
