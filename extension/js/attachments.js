import {permission,ready,inside,compose} from './chat-bridge.js'
export function attachmentBox(form,input,showError){
 const panel=document.createElement('div')
 panel.className='gs-files'
 panel.innerHTML='<button class="btn" type="button">＋ Файлы</button><input type="file" multiple hidden><span>Перетащите сюда или вставьте Ctrl+V</span><div></div>'
 input.closest('.ai-input-wrap').after(panel)
 const picker=panel.querySelector('input'),list=panel.querySelector('div')
 let files=[]
 function render(){
  list.replaceChildren()
  files.forEach((f,i)=>{
   const chip=document.createElement('button')
   chip.type='button';chip.className='btn';chip.textContent=f.name+' ×'
   chip.onclick=()=>{files.splice(i,1);render()}
   list.append(chip)
  })
 }
 function add(items){
  const next=files.concat(Array.from(items))
  if(next.length>10||next.reduce((s,f)=>s+f.size,0)>20*1024*1024)return showError('За раз можно передать до 10 файлов общим размером 20 МБ.')
  files=next;render()
 }
 panel.querySelector('button').onclick=()=>picker.click()
 picker.onchange=()=>{add(picker.files);picker.value=''}
 form.addEventListener('dragover',e=>{if(!panel.hidden&&e.dataTransfer.types.includes('Files')){e.preventDefault();form.classList.add('gs-hover')}})
 form.addEventListener('dragleave',()=>form.classList.remove('gs-hover'))
 form.addEventListener('drop',e=>{
  form.classList.remove('gs-hover')
  if(panel.hidden||!e.dataTransfer.files.length)return
  e.preventDefault();e.stopPropagation();add(e.dataTransfer.files)
 })
 input.addEventListener('paste',e=>{
  if(!panel.hidden&&e.clipboardData.files.length){e.preventDefault();add(e.clipboardData.files)}
 })
 return {
  visible:on=>{panel.hidden=!on},
  get count(){return files.length},
  clear(){files=[];render()},
  async prepare(api,prompt){
   if(!api)await permission()
   const payload=[]
   for(const f of files){
    if(api&&!/^image\/(png|jpeg|webp|gif)$/.test(f.type)&&f.type!=='application/pdf'){
     if(!f.type.startsWith('text/')&&!/\.(md|json|js|ts|py|csv|xml)$/i.test(f.name))throw Error('Для этого формата используйте веб-режим ChatGPT.')
     payload.push({type:'text',text:f.name+'\n'+await f.text()});continue
    }
    const data=await new Promise((resolve,reject)=>{
     const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f)
    })
    if(!api)payload.push({name:f.name,type:f.type,data})
    else payload.push(f.type==='application/pdf'?{type:'file',file:{filename:f.name,file_data:data}}:{type:'image_url',image_url:{url:data}})
   }
   if(api)return [{type:'text',text:prompt},...payload]
   const tab=await chrome.tabs.create({url:'https://chatgpt.com/'})
   await ready(tab.id)
   const result=await inside(tab.id,compose,prompt,payload,null)
   if(!result.sent)throw Error('Проверьте вложения и отправку в открытой вкладке ChatGPT.')
  }
 }
}