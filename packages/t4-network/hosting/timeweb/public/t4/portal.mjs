import {createArchiveClient,newSlot} from "./client.mjs";
const $=id=>document.getElementById(id);
const api=createArchiveClient();
let entries=[],busy=false;
const messages={PILOT_DISABLED:"Сетевое хранилище ещё не подключено.",
  LOGIN_REQUIRED:"Сеанс завершён. Войдите снова.",REVISION_CONFLICT:"Копия изменилась. Обновите список; исходный файл остаётся у вас.",
  ACCOUNT_QUOTA:"Достигнут лимит хранилища.",PACKAGE_SIZE:"Файл превышает допустимый размер.",
  PACKAGE_FORMAT_OR_SIZE:"Выберите файл .iwxa допустимого размера.",SERVICE_UNAVAILABLE:"Хранилище сейчас недоступно.",
  SAVE_READBACK_FAILED:"Сохранение не подтверждено. Обновите список, не удаляя исходный файл.",
  DOWNLOAD_READBACK_FAILED:"Содержимое копии не совпало. Файл не выдан.",
  LOGIN_EXPIRED:"Вход не завершён. Начните заново."};
function status(text){$("status").textContent=text;}
function setBusy(value){
  busy=value;
  for(const control of document.querySelectorAll("button, input, select"))control.disabled=value;
}
function report(error){status(messages[error?.code]||"Операция не подтверждена. Проверьте подключение и обновите список.");}
async function run(fn){if(busy)return;setBusy(true);try{await fn();}catch(e){report(e);if(e.code==="LOGIN_REQUIRED"){ $("archives").hidden=true;$("logout").hidden=true;$("login").hidden=false; }}finally{setBusy(false);}}
function render(){
  const target=$("target"),previous=target.value;
  target.replaceChildren(new Option("Новая копия",""));
  $("list").replaceChildren();
  for(const entry of entries){
    target.append(new Option(entry.filename,entry.slot_id));
    const li=document.createElement("li"),name=document.createElement("strong"),detail=document.createElement("small");
    name.textContent=entry.filename;detail.textContent=Math.ceil(entry.size_bytes/1024)+" КБ · "+String(entry.updated_at??"");
    const download=document.createElement("button");download.type="button";download.textContent="Скачать для восстановления";
    download.addEventListener("click",()=>run(async()=>{
      const file=await api.download(entry),url=URL.createObjectURL(new Blob([file.bytes],{type:"application/octet-stream"}));
      try{const link=document.createElement("a");link.href=url;link.download=file.filename;link.click();}
      finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
      status("Копия проверена. Откройте её через штатный импорт Workspace.");
    }));
    const remove=document.createElement("button");remove.type="button";remove.textContent="Удалить копию";
    remove.addEventListener("click",()=>{if(!confirm("Удалить только сетевую копию "+entry.filename+"? Локальное пространство не изменится."))return;
      void run(async()=>{await api.remove(entry);await refresh();status("Сетевая копия удалена.");});});
    li.append(name,detail,download,remove);$("list").append(li);
  }
  if(entries.some(x=>x.slot_id===previous))target.value=previous;
  $("empty").hidden=entries.length!==0;
}
async function refresh(){entries=await api.list();render();}
$("save-form").addEventListener("submit",event=>{
  event.preventDefault();
  const file=$("archive-file").files?.[0],old=entries.find(x=>x.slot_id===$("target").value);
  if(!file||!$("consent").checked||busy)return;
  if(old&&!confirm("Заменить именно эту сетевую копию? Локальное пространство не изменится."))return;
  const slot=old?.slot_id??newSlot();
  void run(async()=>{
    const saved=await api.save({slot,revision:old?.revision??null,filename:file.name,bytes:new Uint8Array(await file.arrayBuffer())});
    await refresh();$("target").value=saved.slot_id;$("archive-file").value="";$("consent").checked=false;
    status("Сохранено на сервере. Повторное чтение и контрольная сумма совпали.");
  });
});
$("refresh").addEventListener("click",()=>run(async()=>{await refresh();status("Список обновлён.");}));
$("logout").addEventListener("click",()=>run(async()=>{await api.logout();entries=[];render();$("archives").hidden=true;$("logout").hidden=true;$("login").hidden=false;status("Вы вышли из хранилища. Сеанс единого входа может оставаться активным.");}));
void run(async()=>{
  const state=await api.session();$("login").hidden=state.authenticated;$("logout").hidden=!state.authenticated;
  $("archives").hidden=!state.authenticated;
  if(state.authenticated){await refresh();status("Вход выполнен. Лимит файла: "+Math.floor(state.maxBytes/1048576)+" МБ.");}
  else status("Войдите для доступа к своим сетевым копиям.");
});
