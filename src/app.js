let dxcReceipt=null,busyOperation=null;
let lastKnown=window.atuLastPositions||{};
let savedLabels=[];try{savedLabels=window.atuSavedLabels||JSON.parse(localStorage.getItem('atu4k.memoryLabels.v1')||'[]');}catch{}
const controller=new Ladderline.Controller(Array.isArray(savedLabels)?savedLabels:[]);
function persistLabels(){if(window.webkit?.messageHandlers?.labels){window.webkit.messageHandlers.labels.postMessage(controller.labels);}else{localStorage.setItem('atu4k.memoryLabels.v1',JSON.stringify(controller.labels));}}
let dialogMode='save';let selected=3;const $=id=>document.getElementById(id),fmt=n=>Number.isInteger(n)?n.toLocaleString('en-US'):'—';
let pendingDestinationSave=null;let memoryEnabled=false,memoryDialogAction=null;let motorEnabled=false,motorCommandID=0,motorAckTimer=null;let usbOpening=false,usbRequest=0,usbReplyTimer=null;const replyParser=new Ladderline.ReplyParser(controller.limits);
let bridgeMonitoring=false, bridgeRequest=0;
let bridgeReading={status:'disconnected'};
let bridgeMotorPause=null;
let bridgeJogPositions=null, bridgeJogPending=null, bridgeArmContext=null, bridgeGridKey=null;
let startupMotorAddress=window.atuStationConnection?.preferredMotorAddress||'';
function rememberBridgeMotorControls(enabled){
 const address=enabled?$('bridgeAddress').value.trim():'';
 window.webkit?.messageHandlers?.presentation?.postMessage({preferredMotorAddress:address});
}
let bridgeLastNames=window.atuStationConnection?.lastNames||{};
let bridgeNamePending=false, bridgeImportAttempted=false, bridgeNameTarget=null;
let bridgeLastKnown=window.atuStationConnection?.lastKnown||{};
let bridgeSearching=false, bridgeSearchRequest=0;
let sharedBridgeAddress=window.atuStationConnection?.sharedAddress||'';
let manualBridgeAddress=window.atuStationConnection?.manualAddress||'';
let bridgeAddressMode=window.atuStationConnection?.addressMode==='follow'?'follow':'manual';
let recallRFOffChecked=window.atuPresentation?.recallRFOff===true;
const bridgeLabels={
 disconnected:'Disconnected',
 connecting:'Connecting to Station Bridge…',
 live:'Connected',
 'bridge invalid address':'Enter a valid Station Bridge URL',
 'bridge unreachable':'Station Bridge unreachable',
 'bridge invalid response':'Unexpected response from Station Bridge',
 'bridge no steppertune':'ATU4K status unavailable on this Bridge',
 'setup required':'Assign the StepperTune adapter in Station Bridge',
 'adapter missing':'StepperTune USB adapter missing',
 'adapter identity ambiguous':'Multiple StepperTune adapters match',
 'controller not responding':'ATU4K controller not responding',
 'USB port unavailable':'StepperTune USB port unavailable',
 'USB scan unavailable':'Station Bridge USB scan unavailable',
 'unavailable in simulation':'ATU4K unavailable in Bridge simulation',
};
const cards=[['C','Capacitance','Variable capacitor','capacitor','cap'],['L','Inductance','Roller inductor','coil','']];
for(const [axis,title,subtitle,icon,cls] of cards){const card=document.createElement('article');card.className='motor '+cls;card.innerHTML=`<div class="motor-top"><div><h2>${title}</h2><p>${subtitle} · ${axis}</p></div><svg class="component" aria-hidden="true"><use href="#${icon}"/></svg></div><div class="readout"><span class="value" id="value${axis}"></span><span class="unit" id="unit${axis}">STEPS</span></div><div class="track"><div id="track${axis}"></div></div><div class="range"><span>0 MIN</span><span>${fmt(controller.limits[axis])} MAX</span></div><div class="jogs"></div>`;document.querySelector('.motors').append(card);for(const delta of [-100,-1,1,100]){const btn=document.createElement('button');btn.innerHTML=(delta>0?'+':'−')+Math.abs(delta)+`<small>${Math.abs(delta)===1?'FINE':'COARSE'}</small>`;btn.setAttribute('aria-label',title+' '+(delta>0?'increase':'decrease')+' '+Math.abs(delta)+' steps');btn.dataset.axis=axis;btn.dataset.delta=delta;btn.onclick=()=>{if(controller.mode==='bridge'){requestBridgeJog(axis,delta);return;}if(controller.mode==='usb'){requestJog(axis,delta);return;}perform(()=>controller.jog(axis,delta),`${title} ${delta>0?'+':''}${delta} steps`);};card.querySelector('.jogs').append(btn);}}
function status(text,detail,error=false){$('status').textContent=text;$('detail').textContent=detail;$('statusDot').style.background=error?'#ec9a75':'#71d3b0';}
function render(){if(!controller.busy)busyOperation=null;const s=controller.snapshot();
 if(s.mode==='bridge'){
  $('controllerBusy').hidden=true;
  document.body.classList.toggle('usb-control-ready',false);
  document.body.classList.toggle('motors-enabled',false);
  renderBridge();
  return;
 }
 publishDXCState();
 $('controllerBusy').hidden=!s.busy;$('controllerBusyTitle').textContent=busyOperation==='recall'?'Recalling memory…':'Controller busy…';$('controllerBusyDetail').textContent=busyOperation==='recall'?'Moving to the stored position. This can take over a minute. Waiting for controller confirmation.':$('status').textContent;document.body.classList.toggle("usb-control-ready",s.mode==="usb"&&s.connected&&motorEnabled&&memoryEnabled);for(const axis of ['C','L']){
 const cached=s.mode==='usb'&&!Number.isInteger(s.positions[axis])&&Number.isInteger(lastKnown[axis])&&lastKnown[axis]>=0&&lastKnown[axis]<=s.limits[axis];
 renderPosition(axis,cached?lastKnown[axis]:s.positions[axis],cached?'LAST KNOWN · STEPS':'STEPS',
  cached?'Cached reading — not verified current'+(lastKnown.savedAt?' · '+lastKnown.savedAt:''):'Current session position');
}
document.querySelectorAll('.jogs button').forEach(b=>{const n=s.positions[b.dataset.axis]+Number(b.dataset.delta);b.disabled=(s.mode==='usb'&&!motorEnabled)||!s.connected||s.busy||!Number.isInteger(s.positions[b.dataset.axis])||n<0||n>s.limits[b.dataset.axis];});$('connect').textContent=usbOpening?'Cancel':(s.connected?'Disconnect':(s.mode==='usb'?'Connect USB':'Connect simulator'));$('connect').disabled=s.mode==='simulation'&&s.busy;$('connectionLabel').textContent=s.mode==='usb'?(usbOpening?'Connecting to USB…':(s.connected?(controller.deviceBank?'Controller responding · Bank '+controller.deviceBank+(controller.deviceMemory?' · Slot '+controller.deviceMemory:' · Slot not reported'):'USB open · waiting for controller'):'USB disconnected')):(s.connected?'Simulator connected':'Simulator disconnected');$('memories').replaceChildren();for(let i=(s.bank-1)*8;i<s.bank*8;i++){const b=document.createElement('button');b.className='memory';const active=s.mode==='usb'&&controller.deviceBank&&controller.deviceMemory&&i===(controller.deviceBank-1)*8+controller.deviceMemory-1;b.dataset.controllerActive=String(!!active);if(active)b.setAttribute('aria-label','Active on controller · Bank '+controller.deviceBank+' slot '+controller.deviceMemory+' · '+(s.labels[i]||'Unnamed memory'));b.setAttribute('aria-pressed',i===selected);b.disabled=s.busy;const num=document.createElement('span');num.className='mem-no';num.textContent=String(i+1).padStart(2,'0');const label=document.createElement('span');label.className='mem-label';label.textContent=s.labels[i]||(s.mode==='simulation'&&s.memories[i]?'Capture reference':'Unnamed memory');const small=document.createElement('small');small.textContent=s.memories[i]?'C '+fmt(s.memories[i].C)+' · L '+fmt(s.memories[i].L):(s.mode==='usb'?(active?'Active on controller':'Position not queried'):'Select to save');label.append(small);b.append(num,label);b.onclick=()=>{selected=i;if(controller.mode==='usb'&&memoryEnabled&&motorEnabled){render();openHardwareRecall();}else if(controller.mode==='simulation'&&controller.memories[i]){openDemoRecall(i);}else{render();if(controller.mode==='simulation'&&document.body.classList.contains('mini')&&!controller.memories[i])status('Memory '+(i+1)+' has no simulated position','Use Full or Compact to save a simulated preset.');}};$('memories').append(b);}for(let n=1;n<=2;n++){$('bank'+n).setAttribute('aria-pressed',s.bank===n);$('bank'+n).disabled=s.busy;}const m=s.memories[selected];$('selectedName').textContent=selected<0?'No memory slot selected':'Memory '+String(selected+1).padStart(2,'0')+' · '+(s.labels[selected]||(m&&s.mode==='simulation'?'Capture reference':'Unnamed'));$('selectedPositions').textContent=m?'C '+fmt(m.C)+' · L '+fmt(m.L)+' steps':(s.mode==='usb'?'Controller memory positions have not been read.':'Save the current simulated positions to this slot.');$('save').disabled=!s.connected||s.busy||(s.mode==='simulation'&&selected<0)||(s.mode==='usb'&&(!memoryEnabled||!motorEnabled||![1,2].includes(controller.deviceBank)||!Number.isInteger(s.positions.C)||!Number.isInteger(s.positions.L))); $('rename').disabled=s.busy||selected<0;$('discoverUSB').disabled=s.connected||usbOpening;$('usbPort').disabled=s.connected||usbOpening;$('motorPermission').hidden=s.mode!=='usb';$('enableMotors').checked=motorEnabled;$('enableMotors').disabled=!s.connected||s.busy;$('sourceMode').disabled=s.busy;document.body.classList.toggle('motors-enabled',motorEnabled);if(s.mode==='usb'){$('sourceBadge').textContent=motorEnabled?(memoryEnabled?'USB · CONTROL ENABLED':'USB · JOG ENABLED'):(memoryEnabled?'USB · CONNECTED':'USB · READ ONLY');$('sourceSubtitle').textContent=motorEnabled?'RF must remain off':'Movement disabled';$('usbHelp').textContent=motorEnabled?(memoryEnabled?'Motor controls enabled. RF must remain off. Saving requires overwrite confirmation.':'Motor controls enabled. RF must remain off.'):'Select only the StepperTune USB interface. Close other controller apps first. Motor controls are disabled.';$('modeLabel').textContent=motorEnabled?'USB / JOG TEST':'USB / STATUS';}}
async function perform(action,label){try{controller.check();controller.busy=true;status(label+'…','Simulating controller response.');render();await new Promise(r=>setTimeout(r,500));controller.busy=false;action();status(label+' complete','C '+fmt(controller.positions.C)+' · L '+fmt(controller.positions.L)+' steps · Simulated feedback');}catch(e){controller.busy=false;status('Action unavailable',e.message,true);}render();}
$('connect').onclick=()=>{if(controller.mode==='bridge'){toggleBridge();return;}if(controller.mode==='usb'){toggleUSB();return;}controller.connected=!controller.connected;status(controller.connected?'Simulator connected':'Simulator disconnected','No physical USB port is opened.');render();};for(let n=1;n<=2;n++)$('bank'+n).onclick=()=>{if(controller.mode==='bridge'){chooseBridgeBank(n);return;}if(controller.mode==='usb'&&memoryEnabled){if(n===controller.deviceBank){controller.bank=n;render();return;}requestHardwareAction('selectBank',{bank:n},'Selecting controller bank '+n,7000);return;}controller.bank=n;selected=controller.mode==='usb'?-1:(n-1)*8;render();};$('save').onclick=()=>{if(controller.mode==='bridge'){openBridgeSave();return;}if(controller.mode==='usb'){openHardwareSave();return;}dialogMode='save';$('dialogSubmit').textContent='Save position';$('saveTitle').textContent='Save to memory '+(selected+1);$('saveDescription').textContent=(controller.memories[selected]?'Replace this simulated preset with ':'Store ')+'C '+fmt(controller.positions.C)+' · L '+fmt(controller.positions.L)+' steps. Physical controller memories are unchanged.';$('memoryName').value=controller.labels[selected]||'';$('saveDialog').showModal();$('memoryName').focus();};$('cancelSave').onclick=()=>$('saveDialog').close();$('saveForm').onsubmit=e=>{e.preventDefault();if(controller.mode==='bridge'){saveBridgeMemoryName();return;}try{if(dialogMode==='rename'){controller.rename(selected,$('memoryName').value);}else{controller.save(selected,$('memoryName').value);}persistLabels();$('saveDialog').close();status('Memory '+(selected+1)+(dialogMode==='rename'?' renamed':' saved'),dialogMode==='rename'?'Label saved on this computer. Motor positions are unchanged.':'Label saved on this computer. Simulated positions last for this session.');render();}catch(err){status('Save unavailable',err.message,true);}};render();

function setView(mode){document.body.classList.toggle('compact',mode==='compact');document.body.classList.toggle('mini',mode==='mini');for(const m of ['full','compact','mini'])$(m+'View').setAttribute('aria-pressed',m===mode);window.webkit?.messageHandlers?.presentation?.postMessage(mode);}
function setTheme(light){document.body.classList.toggle('light',light);$('darkView').setAttribute('aria-pressed',!light);$('lightView').setAttribute('aria-pressed',light);window.webkit?.messageHandlers?.presentation?.postMessage({light});}
$('fullView').onclick=()=>setView('full');$('compactView').onclick=()=>setView('compact');$('darkView').onclick=()=>setTheme(false);$('lightView').onclick=()=>setTheme(true);

$('rename').onclick=()=>{if(controller.mode==='bridge'){openBridgeRename();return;}dialogMode='rename';$('saveTitle').textContent='Name memory '+String(selected+1).padStart(2,'0');$('saveDescription').textContent='Bank '+controller.bank+' · Slot '+(selected%8+1)+'. This changes only the label saved on this computer, not the motor positions.';$('memoryName').value=controller.labels[selected]||'';$('dialogSubmit').textContent='Save name';$('saveDialog').showModal();$('memoryName').focus();};

$('miniView').onclick=()=>setView('mini');

function postUSB(value){if(controller.mode!=='bridge')window.webkit?.messageHandlers?.usb?.postMessage(value);}
function resetUSBPositions(){pendingDestinationSave=null;clearTimeout(motorAckTimer);memoryEnabled=false;motorEnabled=false;controller.busy=false;controller.positions={C:null,L:null};controller.deviceBank=null;controller.deviceMemory=null;selected=-1;replyParser.reset();}
function toggleUSB(){
 clearTimeout(usbReplyTimer);usbRequest++;resetUSBPositions();
 if(controller.connected||usbOpening){usbOpening=false;controller.connected=false;postUSB({action:'disconnect',request:usbRequest});status('USB disconnected','Motor controls remain disabled.');render();return;}
 if(!window.webkit?.messageHandlers?.usb){status('USB unavailable','This browser preview has no USB transport. Use the Mac app.',true);return;}
 if(!$('usbPort').value){status('Select a USB port','Refresh the list and select the StepperTune interface.',true);return;}
 usbOpening=true;controller.connected=false;status('Opening USB status connection','No movement, bank changes, memory save or recall will be sent.');postUSB({action:'connect',path:$('usbPort').value,request:usbRequest});render();
 usbReplyTimer=setTimeout(()=>{if(controller.mode==='usb'&&usbOpening){usbRequest++;usbOpening=false;controller.connected=false;resetUSBPositions();postUSB({action:'disconnect',request:usbRequest});status('No recognized controller status','Connection closed. Check the port and try explicitly when ready.',true);render();}},10000);
}
function postBridge(message){window.webkit?.messageHandlers?.stationBridge?.postMessage(message);}
function renderPosition(axis,value,unit,description){
 $('value'+axis).textContent=fmt(value);
 $('unit'+axis).textContent=unit;
 $('value'+axis).setAttribute('title',description);
 $('track'+axis).style.width=(Number.isInteger(value)?100*value/controller.limits[axis]:0)+'%';
}
function bridgeCanJog(){
 return bridgeReading.status==='live'&&bridgeReading.can_jog===true;
}
function bridgeAxisReading(axis, reading=bridgeReading){
 return axis==='C'?reading.capacitor_steps:reading.inductor_steps;
}
function bridgeSavedReading(axis, reading=bridgeReading){
 return axis==='C'?reading.last_known_capacitor_steps:reading.last_known_inductor_steps;
}
function bridgeCanUseMemories(){
 return bridgeCanJog()&&bridgeReading.can_memory===true;
}
function bridgeUsesHTTPS(){
 return bridgeMonitoring&&/^https:\/\//i.test($('bridgeAddress').value);
}
function offlineBridge(){
 return ['disconnected','connecting','bridge unreachable','bridge invalid response','bridge no steppertune'].includes(bridgeReading.status);
}
function offlineBridgeNames(){
 return offlineBridge()&&bridgeLastNames.address===$('bridgeAddress').value.trim()?bridgeLastNames:{};
}
function bridgeMemoryLabels(){
 return (bridgeReading.memory_names||offlineBridgeNames().memory_names)?.names||[];
}
function openBridgeRename(){
 if($('rename').disabled)return;
 bridgeNameTarget={device_id:bridgeReading.memory_names.device_id,bank:controller.bank,slot:selected%8+1};
 $('saveTitle').textContent='Name Bank '+bridgeNameTarget.bank+' · Slot '+bridgeNameTarget.slot;
 $('saveDescription').textContent='Station Bridge shares this name with the dashboard.';
 $('memoryName').value=bridgeMemoryLabels()[selected]||'';
 $('dialogSubmit').textContent='Save name';
 $('saveDialog').showModal();
 $('memoryName').focus();
}
function saveBridgeMemoryName(){
 if(!bridgeNameTarget||bridgeNamePending||bridgeJogPending)return;
 requestBridgeMemoryNames({...bridgeNameTarget,name:$('memoryName').value});
 $('saveDialog').close();
}
function requestBridgeMemoryNames(parameters){
 if(!bridgeReading.can_name_memory||bridgeJogPending||bridgeNamePending)return;
 bridgeNamePending=true;
 postBridge({action:'nameMemory',request:bridgeRequest,parameters});
 renderBridge();
}
window.receiveStationBridgeNames=result=>{
 if(controller.mode!=='bridge'||result.request!==bridgeRequest||!bridgeNamePending)return;
 bridgeNamePending=false;
 if(result.lastNames)bridgeLastNames=result.lastNames;
 if(result.memory_names){
  bridgeReading={...bridgeReading,memory_names:result.memory_names};
  status('Memory names saved','Station Bridge now shares these names with its dashboard.');
 }else{
  status('Memory names unavailable',result.error||'Could not save the name on Station Bridge.',true);
 }
 renderBridge();
};
function renderBridgeMemories(){
 const activeBank=bridgeReading.bank, activeSlot=bridgeReading.slot;
 const available=bridgeCanUseMemories();
 const enabled=available&&Boolean(bridgeJogPositions)&&controller.bank===activeBank;
 const instructions=enabled?'Select a slot to recall its preset.':
  available?(controller.bank!==activeBank?'Select this bank on the controller to recall a preset.':
   'Enable motor controls to recall or save a preset.'):
  bridgeUsesHTTPS()&&bridgeReading.can_jog!==true?'Sign in with your Bridge Operator Password to recall or save presets.':
  bridgeReading.status==='live'?'Preset controls are unavailable on this connection.':
  'Connect to Station Bridge for preset controls.';
 const labels=bridgeMemoryLabels();
 const busy=Boolean(bridgeJogPending)||bridgeNamePending;
 const canRename=bridgeReading.can_name_memory===true&&Boolean(bridgeReading.memory_names);
 const key=JSON.stringify([controller.bank,activeBank,activeSlot,selected,available,enabled,busy,canRename,instructions,labels]);
 if(key===bridgeGridKey)return;
 bridgeGridKey=key;
 for(const bank of [1,2]){
  $('bank'+bank).disabled=busy;
  $('bank'+bank).setAttribute('aria-pressed',controller.bank===bank);
 }
 const tiles=[];
 for(let index=(controller.bank-1)*8;index<controller.bank*8;index++){
  const slot=index%8+1;
  const active=controller.bank===activeBank&&slot===activeSlot;
  const button=document.createElement('button');
  button.className='memory';
  button.dataset.controllerActive=String(active);
  button.setAttribute('aria-pressed',selected===index);
  button.disabled=busy;
  const number=document.createElement('span');
  number.className='mem-no';
  number.textContent=String(index+1).padStart(2,'0');
  const label=document.createElement('span');
  label.className='mem-label';
  label.textContent=labels[index]||'Unnamed memory';
  const hint=document.createElement('small');
  hint.textContent=active?'Active on controller':enabled?'Recall preset':'';
  if(hint.textContent)label.append(hint);
  button.append(number,label);
  button.onclick=()=>{
   if(busy)return;
   selected=index;
   renderBridgeMemories();
   if(enabled)openBridgeRecall(slot);
   else if(available&&controller.bank===bridgeReading.bank&&!bridgeJogPositions&&
           document.body.classList.contains('mini'))openMotorControls();
  };
  tiles.push(button);
 }
 $('memories').replaceChildren(...tiles);
 $('selectedName').textContent=selected<0?'No memory selected':'Memory '+String(selected+1).padStart(2,'0')+' · '+(labels[selected]||'Unnamed memory');
 $('selectedPositions').textContent=instructions;
 $('rename').disabled=busy||selected<0||!canRename;
 $('save').disabled=busy||!enabled;
}
function chooseBridgeBank(bank){
 if(bridgeJogPending)return;
 if(bridgeCanUseMemories()&&bank!==bridgeReading.bank){
  requestBridgeMemory({action:'bank',target_bank:bank});
  return;
 }
 controller.bank=bank;
 selected=-1;
 renderBridgeMemories();
}
function bridgePresetDialog(action,slot,bank=bridgeReading.bank){
 const label=bridgeMemoryLabels()[(bank-1)*8+slot-1]||'Unnamed memory';
 const saving=action==='save';
 memoryDialogAction={action,bank,slot,request:bridgeRequest,sourceBank:bridgeReading.bank,
  sourceSlot:bridgeReading.slot??null,positions:{...bridgeJogPositions}};
 $('bridgePresetFeedback').textContent='';
 setMemoryConfirmationRF(!saving);
 $('memoryRF').checked=!saving&&recallRFOffChecked;
 $('memoryDialogTitle').textContent=(saving?'Overwrite':'Recall')+' Bank '+bank+' · Slot '+slot+'?';
 $('memoryDialogDescription').textContent=saving
  ?'Replace '+label+' with capacitor '+fmt(bridgeJogPositions.C)+' and inductor '+fmt(bridgeJogPositions.L)+' steps.'
  :'Move both motors to '+label+'? The tuner will report both positions after recall.';
 $('memorySubmit').textContent=saving?'Overwrite and save':'Recall preset';
 $('memoryDialog').showModal();
}
function openBridgeRecall(slot){bridgePresetDialog('recall',slot);}
function openBridgeSave(){
 if($('save').disabled)return;
 $('destinationPositions').textContent='Current capacitor: '+fmt(bridgeJogPositions.C)+' steps · Inductor: '+fmt(bridgeJogPositions.L)+' steps.';
 $('destinationBank').value=String(bridgeReading.bank);
 $('destinationBank').disabled=false;
 updateDestinationSlots();
 $('destinationSlot').value=String(selected>=0?selected%8+1:1);
 $('destinationDialog').showModal();
}
function reviewBridgeSave(){
 const bank=Number($('destinationBank').value);
 const slot=Number($('destinationSlot').value);
 if($('save').disabled||![1,2].includes(bank)||!Number.isInteger(slot)||slot<1||slot>8)return;
 $('destinationDialog').close();
 bridgePresetDialog('save',slot,bank);
}
function bridgePresetBlockReason(choice){
 if(choice.request!==bridgeRequest||!bridgeMonitoring)return 'The Bridge connection changed. Reconnect and confirm the tuner positions.';
 if(bridgeReading.status!=='live')return (bridgeLabels[bridgeReading.status]||'Tuner status unavailable')+
  '. Wait for it to reconnect, then verify the tuner positions and enable motor controls again.';
 if(!bridgeCanJog())return 'Operator access expired or changed. Sign in and enable motor controls again.';
 if(!bridgeCanUseMemories())return 'Preset controls are unavailable on this connection.';
 if(bridgeJogPending||bridgeNamePending)return 'Another tuner operation is in progress. Wait for it to finish.';
 if(choice.sourceBank!==bridgeReading.bank||choice.sourceSlot!==(bridgeReading.slot??null)){
  return 'The tuner’s bank or active memory changed. Check the new state and select the preset again.';
 }
 if(!bridgeJogPositions)return 'Motor controls locked. Verify the tuner positions and enable them again.';
 if(['C','L'].some(axis=>choice.positions[axis]!==bridgeJogPositions[axis])){
  return 'The tuner positions changed. Review the new readings and select the preset again.';
 }
 return '';
}
function cancelBridgePreset(choice, reason){
 memoryDialogAction=null;
 $('memoryDialog').close();
 $('bridgePresetFeedback').textContent=(choice.action==='recall'?'Recall canceled. ':'Save canceled. ')+reason;
}
function confirmBridgeMemory(){
 const choice=memoryDialogAction;
 if(!choice)return;
 const reason=bridgePresetBlockReason(choice);
 if(reason){cancelBridgePreset(choice,reason);return;}
 if(choice.action==='recall'&&!$('memoryRF').checked)return;
 memoryDialogAction=null;
 $('memoryDialog').close();
 const memory={action:choice.action,target_bank:choice.bank,target_slot:choice.slot,
  capacitor_steps:choice.positions.C,inductor_steps:choice.positions.L,rf_off:true};
 if(choice.bank!==bridgeReading.bank)requestBridgeMemory({action:'bank',target_bank:choice.bank},memory);
 else requestBridgeMemory(memory);
}
function requestBridgeMemory(memory,next,dxcID){
 if(!bridgeCanUseMemories()||bridgeJogPending||bridgeNamePending)return;
 bridgeJogPending={memory,next,dxcID};
 const labels={bank:'Selecting bank',recall:'Recalling memory',save:'Saving memory'};
 status(labels[memory.action]+'…','Waiting for the controller to confirm.');
 postBridge({action:'jog',request:bridgeRequest,parameters:{...memory,bank:bridgeReading.bank,slot:bridgeReading.slot??null}});
 renderBridge();
}
function finishBridgeMemory(memory,result,next,dxcID){
 const reading=result.reading;
 if(reading?.status!=='live'||reading.bank!==memory.target_bank||
    (memory.action!=='bank'&&(reading.slot!==memory.target_slot||
     !Number.isInteger(reading.capacitor_steps)||!Number.isInteger(reading.inductor_steps)))){
  bridgeJogPositions=null;
  if(dxcID)dxcReceipt={id:dxcID,status:'failed',message:result.error||'The Bridge could not confirm the memory operation.'};
  status('Memory operation unconfirmed',result.error||'Verify the tuner state before continuing.',true);
 }else{
  bridgeReading={...reading,can_memory:true,can_name_memory:bridgeReading.can_name_memory,memory_names:reading.memory_names||bridgeReading.memory_names};
  controller.bank=reading.bank;
  selected=Number.isInteger(reading.slot)?(reading.bank-1)*8+reading.slot-1:-1;
  if(memory.action!=='bank'&&bridgeJogPositions){
   bridgeJogPositions={C:reading.capacitor_steps,L:reading.inductor_steps};
  }
  if(bridgeJogPositions)bridgeJogPositions.slot=reading.slot;
  if(next&&bridgeJogPositions){requestBridgeMemory(next);return;}
  if(dxcID)dxcReceipt={id:dxcID,status:'complete'};
  const labels={bank:'Bank confirmed',recall:'Memory recalled',save:'Memory saved'};
  status(labels[memory.action],'Bank '+reading.bank+(reading.slot?' · Slot '+reading.slot:''));
 }
 renderBridge();
}
function renderBridge(){
 publishDXCState();
 const canJog=bridgeCanJog();
 document.body.classList.toggle('bridge-jog-available',canJog);
 $('bridgeControlLabel').textContent=bridgeJogPositions?'Jog enabled':canJog?'Jog available':'Read-only';
 $('sourceSubtitle').textContent=bridgeJogPositions?'RF must remain off':canJog?'Movement disabled':'Read-only';
 $('motorPermission').hidden=!canJog&&!bridgeMotorPause;
 $('motorPermissionNote').textContent=bridgeMotorPause?'Paused · Waiting for tuner · Keep RF off':bridgeJogPositions?'RF must remain off':'Off by default · Confirm current positions before enabling';
 $('enableMotors').checked=Boolean(bridgeJogPositions||bridgeMotorPause);
 $('enableMotors').disabled=Boolean(bridgeJogPending)||bridgeNamePending;
 $('sourceMode').disabled=Boolean(bridgeJogPending)||bridgeNamePending;
 renderBridgeMemories();
 const capacitor=bridgeReading.capacitor_steps, inductor=bridgeReading.inductor_steps;
 const offline=offlineBridge();
 const cacheMatches=offline&&bridgeLastKnown.address===$('bridgeAddress').value.trim();
 let showingSaved=false;
 for(const [axis,reported,key] of [['C',capacitor,'capacitor_steps'],['L',inductor,'inductor_steps']]){
  const saved=cacheMatches?bridgeLastKnown[key]:bridgeSavedReading(axis);
  const starting=bridgeJogPositions?.[axis];
  const seeded=!Number.isInteger(reported)&&Number.isInteger(starting);
  const cached=!Number.isInteger(reported)&&Number.isInteger(saved)&&saved>=0&&saved<=controller.limits[axis];
  showingSaved ||= cached&&!seeded;
  const unit=offline?'OFFLINE · LAST KNOWN · STEPS':'LAST KNOWN · STEPS';
  renderPosition(axis,seeded?starting:cached?saved:reported,seeded?'STARTING · STEPS':cached?unit:'STEPS',
   seeded?'Starting position you confirmed':cached?'Saved reading from this Station Bridge':'Last position reported by the controller');
 }
 const note=showingSaved?(offline?'Offline. Showing the last values received from this Bridge.':'Last known values are saved by Station Bridge.'):
  bridgeJogPositions?'Starting values update as the controller confirms each jog.':
  Number.isInteger(capacitor)||Number.isInteger(inductor)?'Last positions reported by the controller.':'Waiting for the controller to report positions.';
 $('bridgePositionNote').hidden=!showingSaved&&bridgeReading.status!=='live';
 if($('bridgePositionNote').textContent!==note)$('bridgePositionNote').textContent=note;
 document.querySelectorAll('.jogs button').forEach(button=>{
  const axis=button.dataset.axis;
  const current=bridgeJogPositions?.[axis];
  const target=current+Number(button.dataset.delta);
  button.disabled=!canJog||Boolean(bridgeJogPending)||bridgeNamePending||!Number.isInteger(current)||target<0||target>controller.limits[axis];
 });
 const cachedMemory=offlineBridgeNames();
 const bank=bridgeReading.bank??cachedMemory.bank, slot=bridgeReading.slot??cachedMemory.slot;
 const name=Number.isInteger(bank)&&Number.isInteger(slot)?bridgeMemoryLabels()[(bank-1)*8+slot-1]:'';
 const slotText=[fmt(slot),name,Number.isInteger(cachedMemory.slot)?'Last known':''].filter(Boolean).join(' · ');
 const readings=[
  ['bridgeState',bridgeLabels[bridgeReading.status]||'ATU4K status unavailable'],
  ['bridgeBank',fmt(bank)],
  ['bridgeSlot',slotText],
 ];
 for(const [id,value] of readings)if($(id).textContent!==value)$(id).textContent=value;
 $('connect').textContent=bridgeMonitoring?'Disconnect':'Connect';
 $('connect').disabled=bridgeSearching||Boolean(bridgeJogPending)||bridgeNamePending;
 $('bridgeOperator').hidden=!bridgeUsesHTTPS();
 $('bridgeOperatorSignIn').textContent=bridgeReading.can_jog===true?'Operator password…':'Operator sign-in';
 $('bridgeAddress').disabled=bridgeMonitoring;
 $('bridgeAddress').readOnly=bridgeAddressMode==='follow';
 $('bridgeAddressMode').disabled=bridgeMonitoring||bridgeSearching;
 $('findBridge').hidden=bridgeAddressMode==='follow';
 $('findBridge').disabled=bridgeMonitoring||bridgeSearching||bridgeAddressMode==='follow';
 $('foundBridges').disabled=bridgeMonitoring||bridgeSearching;
}
function resetBridgeDiscovery(){
 bridgeSearching=false;
 bridgeSearchRequest++;
 $('foundBridges').replaceChildren();
 $('foundBridges').hidden=true;
 $('bridgeDiscoveryStatus').textContent='';
 $('bridgeDiscoveryStatus').hidden=true;
}
$('findBridge').onclick=()=>{
 if(controller.mode!=='bridge'||bridgeMonitoring||bridgeSearching||bridgeAddressMode!=='manual')return;
 resetBridgeDiscovery();
 const available=Boolean(window.webkit?.messageHandlers?.stationBridge);
 bridgeSearching=available;
 $('bridgeDiscoveryStatus').hidden=false;
 $('bridgeDiscoveryStatus').textContent=available?'Looking for Station Bridges…':'Enter the Station Bridge address manually in this preview.';
 if(available)postBridge({action:'find',request:bridgeSearchRequest});
 renderBridge();
};
window.receiveStationBridgeDiscovery=result=>{
 if(controller.mode!=='bridge'||!bridgeSearching||result.request!==bridgeSearchRequest)return;
 bridgeSearching=false;
 const picker=$('foundBridges');
 const bridges=result.bridges;
 const first=document.createElement('option');
 first.value='';
 first.textContent='Choose a Station Bridge…';
 picker.append(first);
 for(const bridge of bridges){
  const option=document.createElement('option');
  option.value=bridge.address;
  option.textContent=bridge.name+(bridge.local?' · This Mac':'')+' · '+new URL(bridge.address).host;
  picker.append(option);
 }
 picker.hidden=bridges.length<2;
 picker.value=bridges.some(bridge=>bridge.address===$('bridgeAddress').value)?$('bridgeAddress').value:'';
 if(bridges.length===1)$('bridgeAddress').value=bridges[0].address;
 $('bridgeDiscoveryStatus').textContent=bridges.length===1?'Station Bridge found. Click Connect.':
  bridges.length>1?'Choose a Station Bridge, then click Connect.':
  result.error?'Discovery unavailable. Check Local Network access or enter the address manually.':'No Station Bridges found. Enter the address manually or try again.';
 renderBridge();
};
$('foundBridges').onchange=()=>{
 if($('foundBridges').value)$('bridgeAddress').value=$('foundBridges').value;
 renderBridge();
};
$('bridgeAddress').oninput=renderBridge;
$('bridgeOperatorSignIn').onclick=()=>{
 if(!bridgeMonitoring||bridgeJogPending||bridgeNamePending)return;
 $('bridgeOperatorSignIn').disabled=true;
 postBridge({action:'operatorSignIn',request:bridgeRequest});
};
window.receiveStationBridgeSignIn=result=>{
 if(result.request!==bridgeRequest)return;
 $('bridgeOperatorSignIn').disabled=false;
 $('bridgeOperatorMessage').textContent=result.message||'';
 renderBridge();
};
function toggleBridge(){
 if(bridgeSearching||bridgeJogPending||bridgeNamePending)return;
 $('bridgeOperatorSignIn').disabled=false;
 $('bridgeOperatorMessage').textContent='';
 if(bridgeMonitoring){
  bridgeMotorPause=null;
  startupMotorAddress='';
  bridgeMonitoring=false;
  bridgeImportAttempted=false;
  bridgeJogPositions=null;
  bridgeRequest++;
  bridgeReading={status:'disconnected'};
  postBridge({action:'disconnect'});
 }else if(!window.webkit?.messageHandlers?.stationBridge){
  bridgeReading={status:'bridge unreachable'};
 }else{
  bridgeMonitoring=true;
  bridgeReading={status:'connecting'};
  postBridge({action:'connect',address:$('bridgeAddress').value,mode:bridgeAddressMode,request:++bridgeRequest});
 }
 renderBridge();
}
window.receiveStationBridgeProfile=profile=>{
 if(typeof profile.address!=='string'||!profile.address)return;
 sharedBridgeAddress=profile.address;
 if(controller.mode!=='bridge'||bridgeAddressMode!=='follow'||$('bridgeAddress').value===sharedBridgeAddress)return;
 // Let the current tuner operation or confirmation finish on its original Bridge.
 if(bridgeJogPending||bridgeNamePending||document.querySelector('dialog[open]'))return;
 const connected=bridgeMonitoring;
 if(connected)toggleBridge();
 startupMotorAddress='';
 bridgeArmContext=null;
 bridgeGridKey=null;
 $('bridgeAddress').value=sharedBridgeAddress;
 $('bridgeDiscoveryStatus').hidden=false;
 $('bridgeDiscoveryStatus').textContent='Using the shared DX Caliber address. Confirm motor controls for this connection.';
 if(connected)toggleBridge();
};
$('bridgeAddressMode').onchange=()=>{
 if(bridgeAddressMode==='manual')manualBridgeAddress=$('bridgeAddress').value.trim();
 bridgeAddressMode=$('bridgeAddressMode').value;
 resetBridgeDiscovery();
 $('bridgeAddress').value=bridgeAddressMode==='follow'?sharedBridgeAddress:manualBridgeAddress;
 startupMotorAddress='';
 postBridge({action:'addressMode',mode:bridgeAddressMode});
 if(bridgeAddressMode==='follow')postBridge({action:'profile'});
 renderBridge();
};
setInterval(()=>{
 if(controller.mode==='bridge'&&bridgeAddressMode==='follow')postBridge({action:'profile'});
},2500);
function checkMotorPause(reading){
 const silent=reading.status==='controller not responding';
 const device=reading.memory_names?.device_id;
 const now=Date.now();
 if(!bridgeMotorPause&&silent&&bridgeJogPositions&&bridgeCanJog()&&!bridgeJogPending&&
    device&&device===bridgeReading.memory_names?.device_id&&reading.can_jog===true){
  bridgeMotorPause={device,request:bridgeRequest,bank:bridgeReading.bank,positions:bridgeJogPositions,until:now+8000};
  bridgeJogPositions=null;
  status('Motor controls paused','Waiting for the same tuner to respond. Keep RF off.');
 }
 const pause=bridgeMotorPause;
 if(!pause)return;
 const same=pause.request===bridgeRequest&&pause.device===device&&reading.can_jog===true&&now<pause.until;
 if(same&&silent)return;
 bridgeMotorPause=null;
 // Only restore the previously confirmed pair. A status poll never issues commands.
 if(same&&reading.status==='live'&&reading.bank===pause.bank&&
    (reading.slot??null)===(pause.positions.slot??null)&&['C','L'].every(axis=>
      (bridgeAxisReading(axis,reading)??bridgeSavedReading(axis,reading))===pause.positions[axis])){
  bridgeJogPositions=pause.positions;
  status('Motor controls resumed','Tuner responded with matching settings. Keep RF off.');
 }else status('Motor controls locked','Verify the current positions before enabling again.',true);
}
window.receiveStationBridge=reading=>{
 if(controller.mode!=='bridge'||!bridgeMonitoring||reading.request!==bridgeRequest)return;
 if(reading.status==='bridge invalid address')bridgeMonitoring=false;
 if(reading.lastKnown)bridgeLastKnown=reading.lastKnown;
 if(reading.lastNames)bridgeLastNames=reading.lastNames;
 if(reading.status==='live'&&reading.bank!==bridgeReading.bank){
  controller.bank=reading.bank;
  selected=-1;
 }
 const resuming=Boolean(bridgeMotorPause);
 checkMotorPause(reading);
 // A normal poll can omit the active slot and report only saved step counts.
 // Keep the operator's confirmed values, never arm or set a target from cache.
 if(bridgeJogPositions&&(reading.can_jog!==true||reading.status!=='live'||(!resuming&&reading.bank!==bridgeReading.bank)||
    (reading.slot!=null&&bridgeJogPositions.slot!=null&&reading.slot!==bridgeJogPositions.slot)||
    ['C','L'].some(axis=>{
     const value=bridgeAxisReading(axis,reading)??bridgeSavedReading(axis,reading);
     return Number.isInteger(value)?value!==bridgeJogPositions[axis]:Number.isInteger(bridgeAxisReading(axis));
    }))){
  bridgeJogPositions=null;
  status('Motor controls locked','Verify the current positions before enabling again.',true);
 }
 if(bridgeJogPositions&&reading.slot!=null)bridgeJogPositions.slot=reading.slot;
 bridgeReading=reading;
 if($('memoryDialog').open&&memoryDialogAction?.request!==undefined){
  const reason=bridgePresetBlockReason(memoryDialogAction);
  if(reason)cancelBridgePreset(memoryDialogAction,reason);
 }
 const memory=reading.memory_names;
 if(!bridgeImportAttempted&&reading.can_name_memory&&memory&&!memory.initialized&&controller.labels.some(Boolean)&&!bridgeJogPending){
  bridgeImportAttempted=true;
  requestBridgeMemoryNames({device_id:memory.device_id,import:controller.labels});
 }
 renderBridge();
 if(startupMotorAddress&&startupMotorAddress===$('bridgeAddress').value.trim()&&bridgeCanJog()&&
    !bridgeJogPositions&&!bridgeMotorPause&&!bridgeJogPending&&!bridgeNamePending&&!$('motorDialog').open){
  startupMotorAddress='';
  openMotorControls();
 }
};
function requestBridgeJog(axis,delta){
 const current=bridgeJogPositions?.[axis];
 const target=current+delta;
 if(!bridgeCanJog()||bridgeJogPending||bridgeNamePending||!Number.isInteger(current)||![-100,-1,1,100].includes(delta)||
    target<0||target>controller.limits[axis])return;
 bridgeJogPending={axis,target};
 status('Jogging '+(axis==='C'?'capacitor':'inductor')+'…','Waiting for the controller to confirm the new position.');
 postBridge({action:'jog',request:bridgeRequest,parameters:{axis,delta,current,bank:bridgeReading.bank,slot:bridgeReading.slot??null,rf_off:true}});
 renderBridge();
}
window.receiveStationBridgeJog=result=>{
 if(controller.mode!=='bridge'||result.request!==bridgeRequest||!bridgeJogPending)return;
 const {axis,target,memory,next,dxcID}=bridgeJogPending;
 bridgeJogPending=null;
 if(memory){finishBridgeMemory(memory,result,next,dxcID);return;}
 if(bridgeJogPositions&&result.reading?.status==='live'&&bridgeAxisReading(axis,result.reading)===target){
  bridgeJogPositions[axis]=target;
  bridgeJogPositions.slot=result.reading.slot??bridgeJogPositions.slot;
  bridgeReading={...result.reading,can_memory:bridgeReading.can_memory,can_name_memory:bridgeReading.can_name_memory,memory_names:result.reading.memory_names||bridgeReading.memory_names};
  status('Jog confirmed',(axis==='C'?'Capacitor':'Inductor')+' confirmed at '+fmt(target)+' steps.');
 }else{
  bridgeJogPositions=null;
  status('Jog unavailable',result.error||'The controller did not confirm the target position.',true);
 }
 renderBridge();
};
function selectSource(mode,remember=false){
 if(controller.busy||bridgeJogPending||bridgeNamePending)return;
 $('bridgeOperatorSignIn').disabled=false;
 $('bridgeOperatorMessage').textContent='';
 bridgeMotorPause=null;
 bridgeJogPositions=null;
 bridgeImportAttempted=false;
 bridgeGridKey=null;
 const wasUSB=controller.mode==='usb';
 resetUSBPositions();
 clearTimeout(usbReplyTimer);
 usbRequest++;
 if(wasUSB)postUSB({action:'disconnect',request:usbRequest});
 usbOpening=false;
 bridgeMonitoring=false;
 bridgeRequest++;
 bridgeReading={status:'disconnected'};
 resetBridgeDiscovery();
 const viaBridge=mode==='bridge', viaUSB=mode==='usb';
 if(viaUSB)$('motorPermissionNote').textContent='Off by default · Confirm current positions before enabling';
 postBridge({action:'source',bridge:viaBridge,remember});
 controller.setMode(mode);
 selected=mode==='simulation'?3:-1;
 $('sourceMode').value=mode;
 $('sourceMode').hidden=mode==='simulation';
 document.body.classList.toggle('usb',viaUSB);
 document.body.classList.toggle('station-bridge',viaBridge);
 $('bridgeAddressModeLabel').hidden=$('bridgeAddressMode').hidden=
  $('bridgeAddressLabel').hidden=$('bridgeAddress').hidden=$('bridgeStatus').hidden=!viaBridge;
 if(!viaBridge)$('bridgePositionNote').hidden=true;
 $('findBridge').hidden=!viaBridge||bridgeAddressMode==='follow';
 $('sourceBadge').textContent=viaBridge?'STATION BRIDGE':viaUSB?'USB · READ ONLY':'DEMO · No hardware control';
 $('modeLabel').textContent=viaBridge?'BRIDGE / STATUS':viaUSB?'USB / STATUS':'SIM / LOCAL';
 document.title='ATU4K Control · '+(viaBridge?'Station Bridge':viaUSB?'USB status only':'Simulation');
 $('sourceSubtitle').textContent=viaBridge?'Read-only':viaUSB?'Movement disabled':'No hardware connected';
 $('usbPort').hidden=$('refreshPorts').hidden=$('discoverUSB').hidden=$('usbHelp').hidden=!viaUSB;
 document.querySelector('.connection-left span').textContent=viaUSB?'1200 baud · Limits entered manually · Bank buttons select the controller bank':'Virtual USB controller · Mac + Windows interface preview';
 if(viaUSB)postUSB({action:'ports'});
 if(viaBridge)status('Motor controls disabled','Enable motor controls to confirm RF is off and verify the starting positions.');
 else status(viaUSB?'USB status-only mode':'Simulation ready',viaUSB?'Positions are unknown until reported. Hardware controls are disabled.':'Simulated positions only. USB control is inactive.');
 render();
}
$('bridgeAddress').onkeydown=event=>{
 if(event.key==='Enter'&&!bridgeMonitoring){event.preventDefault();toggleBridge();}
};
$('refreshPorts').onclick=()=>postUSB({action:'ports'});
$('discoverUSB').onclick=()=>{if(!window.webkit?.messageHandlers?.usb){status('Discovery unavailable','USB discovery requires the native Mac app.',true);return;}postUSB({action:'discover'});};
window.receiveUSB=event=>{
 if(event.type==='ports'){
  const current=$('usbPort').value,devices=event.devices||(event.ports||[]).map(path=>({path,likely:false}));$('usbPort').replaceChildren();const option=document.createElement('option');option.value='';option.textContent=devices.length?'Select USB serial port…':'No USB serial ports found';$('usbPort').append(option);
  for(const device of devices){const option=document.createElement('option');option.value=device.path;option.textContent=(device.likely?'CP210x · ':'')+device.path+(device['USB Serial Number']?' · '+device['USB Serial Number']:'');$('usbPort').append(option);}
  if(devices.some(d=>d.path===current))$('usbPort').value=current;
  if(event.discovery&&controller.mode==='usb'&&!controller.connected&&!usbOpening){const candidates=devices.filter(d=>d.likely);if(candidates.length===1){$('usbPort').value=candidates[0].path;status('Likely StepperTune USB adapter found','CP210x selected. Confirm this is your controller, then click Connect USB.');}else if(candidates.length>1){$('usbPort').value='';status('Multiple CP210x adapters found','Choose the StepperTune port from the list. No port has been opened.');}else{status('No CP210x adapter identified','Check the USB cable and power, or select the correct port manually.');}}
  return;
 }
 if(event.generation!==usbRequest||controller.mode!=='usb')return;
 if(dxcReceipt?.status==='pending'&&['bankComplete','recallComplete','saveComplete','error','closed','memoryRejected','motorsLocked'].includes(event.type)){dxcReceipt.status=['bankComplete','recallComplete'].includes(event.type)?'complete':'failed';dxcReceipt.message=event.message||dxcReceipt.status;}
 if(event.lastKnown)lastKnown={...event.lastKnown};
 if(event.type==='data'){
  for(const reply of replyParser.feed(atob(event.base64))){
   if(['bank','memory','position'].includes(reply.type)){clearTimeout(usbReplyTimer);usbOpening=false;controller.connected=true;if(reply.type==='bank'){if(!memoryEnabled&&!controller.deviceBank)postUSB({action:'enableMemory',enabled:true,rfOff:false,request:usbRequest});if(controller.deviceBank!==null&&controller.deviceBank!==reply.bank)controller.deviceMemory=null;controller.deviceBank=reply.bank;controller.bank=reply.bank;selected=controller.deviceMemory?(reply.bank-1)*8+controller.deviceMemory-1:-1;}if(reply.type==='memory'&&!reply.ack){controller.deviceMemory=reply.slot;if(controller.deviceBank){controller.bank=controller.deviceBank;selected=(controller.deviceBank-1)*8+reply.slot-1;}}if(reply.type==='position')Object.assign(controller.positions,reply.positions);status('Controller reply · '+reply.raw.trim(),'Reported '+new Date().toLocaleTimeString()+(motorEnabled?' · Jog controls enabled · RF must remain off':' · Movement disabled')+' · Limits entered manually');}
   else if(reply.type==='invalid'){resetUSBPositions();status('Invalid controller reply',reply.reason+'; positions cleared.',true);}
   else status('Unrecognized controller message',reply.raw,true);
  }
 }else if(event.type==='memoryEnabled'){
  memoryEnabled=event.enabled;status(memoryEnabled?'USB controller ready':'USB preset connection unavailable','Saving requires a separate overwrite confirmation.');
 }else if(event.type==='bankComplete'){
  clearTimeout(motorAckTimer);controller.busy=false;
  if(pendingDestinationSave){const target=pendingDestinationSave;pendingDestinationSave=null;if(controller.deviceBank===target.bank&&motorEnabled&&memoryEnabled&&controller.positions.C===target.C&&controller.positions.L===target.L){requestHardwareAction('saveMemory',{bank:target.bank,slot:target.slot,rfOff:false},'Saving Bank '+target.bank+' · Memory '+target.slot,12000);}else{status('Save cancelled','Bank or current positions changed. No save sent.',true);}}
  else status('Controller bank confirmed','Bank '+controller.deviceBank+' · No recall sent.');
 }else if((event.type==='recallComplete'||event.type==='saveComplete')){
  clearTimeout(motorAckTimer);controller.busy=false;controller.positions={C:event.C,L:event.L};if([1,2].includes(event.bank)&&Number.isInteger(event.slot)&&event.slot>=1&&event.slot<=8){controller.memories[(event.bank-1)*8+event.slot-1]={C:event.C,L:event.L};}status(event.type==='saveComplete'?'Hardware memory save confirmed':'Hardware request complete','Controller reports C '+fmt(event.C)+' · L '+fmt(event.L)+' steps. Verify physically.');
 }else if(event.type==='memoryRejected'){pendingDestinationSave=null;
  if(!event.busy){clearTimeout(motorAckTimer);controller.busy=false;}status('Preset command not sent',event.message,true);
 }else if(event.type==='motorsEnabled'){
  clearTimeout(motorAckTimer);motorEnabled=true;controller.busy=false;controller.positions={C:event.C,L:event.L};status('Jog controls enabled','Starting positions entered manually · RF must remain off · No movement sent yet.');
 }else if(event.type==='motorsLocked'){
  clearTimeout(motorAckTimer);motorEnabled=false;controller.busy=false;controller.positions={C:null,L:null};status('Motor controls locked',event.message||'Verify current positions before enabling again.',true);
 }else if(event.type==='jogComplete'){
  clearTimeout(motorAckTimer);controller.busy=false;status('Jog verified by controller reply','C '+fmt(controller.positions.C)+' · L '+fmt(controller.positions.L)+' · RF must remain off');
 }else if(event.type==='jogRejected'){
  if(!event.busy){clearTimeout(motorAckTimer);controller.busy=false;}status('Jog not sent',event.message,true);
 }else if(event.type==='error'||event.type==='closed'){clearTimeout(usbReplyTimer);usbOpening=false;controller.connected=false;resetUSBPositions();status(event.type==='error'?'USB connection unavailable':'USB disconnected',event.message||'Reported positions cleared.',event.type==='error');}
 render();
};

$('enableMotors').onchange=()=>{
 const viaBridge=controller.mode==='bridge';
 if(viaBridge&&(bridgeJogPositions||bridgeMotorPause)){
  bridgeMotorPause=null;
  bridgeJogPositions=null;
  rememberBridgeMotorControls(false);
  status('Motor controls disabled','Enable them again before jogging.');
  renderBridge();
  return;
 }
 if(!viaBridge&&motorEnabled){postUSB({action:'disableMotors',request:usbRequest});return;}
 openMotorControls();
};
function openMotorControls(){
 const viaBridge=controller.mode==='bridge';
 if(viaBridge)startupMotorAddress='';
 $('enableMotors').checked=false;
 $('bridgeRFConfirm').hidden=!viaBridge;
 $('bridgeRFOff').required=viaBridge;
 $('bridgeRFOff').checked=false;
 bridgeArmContext=viaBridge?{...bridgeReading,request:bridgeRequest}:null;
 for(const axis of ['C','L']){
  const live=viaBridge?bridgeAxisReading(axis):controller.positions[axis];
  const cached=viaBridge?bridgeSavedReading(axis):lastKnown[axis];
  const value=Number.isInteger(live)?live:cached;
  $('current'+axis).value=Number.isInteger(value)&&value>=0&&value<=controller.limits[axis]?String(value):'';
 }
 $('motorDialog').showModal();
}
$('cancelMotors').onclick=()=>$('motorDialog').close();
$('motorForm').onsubmit=event=>{
 event.preventDefault();
 const C=Number($('currentC').value),L=Number($('currentL').value);
 if(!$('currentC').value||!$('currentL').value||!Number.isInteger(C)||!Number.isInteger(L)||C<0||C>9555||L<0||L>9200)return;
 if(controller.mode==='bridge'){
  if(!bridgeCanJog()||bridgeJogPending||!$('bridgeRFOff').checked)return;
  const positions={C,L};
  if(bridgeRequest!==bridgeArmContext?.request||bridgeReading.bank!==bridgeArmContext?.bank||bridgeReading.slot!==bridgeArmContext?.slot||
     ['C','L'].some(axis=>Number.isInteger(bridgeAxisReading(axis))&&bridgeAxisReading(axis)!==positions[axis])){
   status('Motor controls disabled','The Bridge status changed. Open the enable dialog and review the latest readings.',true);
  }else{
   bridgeJogPositions={...positions,slot:bridgeReading.slot};
   rememberBridgeMotorControls(true);
   status('Motor controls enabled',document.body.classList.contains('mini')?
    'Select the memory again to review and confirm recall.':'RF must remain off while jogging.');
  }
  renderBridge();
 }else{
  if(controller.mode!=='usb'||!controller.connected||controller.busy)return;
  postUSB({action:'enableMotors',request:usbRequest,C,L,rfOff:true});
 }
 $('motorDialog').close();
};
function requestJog(axis,delta){if(!motorEnabled||controller.mode!=='usb'||!controller.connected||controller.busy)return;const target=controller.positions[axis]+delta;if(!Number.isInteger(controller.positions[axis])||target<0||target>controller.limits[axis]){status('Jog not sent','Configured limit would be exceeded.',true);return;}controller.busy=true;controller.deviceMemory=null;status('Jog '+axis+' '+(delta>0?'+':'')+delta+' steps…','Waiting for the exact position reply. No automatic retry.');render();postUSB({action:'jog',request:usbRequest,axis,delta,id:++motorCommandID});motorAckTimer=setTimeout(()=>{if(controller.busy){const request=++usbRequest;postUSB({action:'disconnect',request});controller.connected=false;resetUSBPositions();status('Position uncertain','Connection closed after missing jog reply. No retry or return move sent.',true);render();}},12000);}

$('cancelMemory').onclick=()=>$('memoryDialog').close();
function openHardwareRecall(){setMemoryConfirmationRF(false);if(!memoryEnabled||!motorEnabled||!controller.connected||controller.busy||selected<0||controller.deviceBank!==controller.bank)return;memoryDialogAction={bank:controller.bank,slot:selected%8+1};$('memoryDialogTitle').textContent='Recall Bank '+controller.bank+' · Slot '+(selected%8+1);$('memoryDialogDescription').textContent='Move both motors to '+(controller.labels[selected]||'Unnamed memory')+'? Keep RF off. The controller will report the capacitor and inductor positions after recall.';$('memoryRF').checked=false;$('memorySubmit').textContent='OK';$('memoryDialog').showModal();}
$('memoryForm').onsubmit=e=>{e.preventDefault();if(controller.mode==='bridge'){confirmBridgeMemory();return;}if(memoryDialogAction?.demo){const slot=memoryDialogAction.slot;$('memoryDialog').close();if(controller.mode==='simulation')perform(()=>controller.recall(slot),'Recall memory '+(slot+1));return;}const saving=memoryDialogAction?.save===true;if((memoryDialogAction==='enable'&&!$('memoryRF').checked)||controller.mode!=='usb'||!controller.connected||controller.busy)return;if(memoryDialogAction==='enable'){postUSB({action:'enableMemory',enabled:true,rfOff:true,request:usbRequest});}else if(memoryEnabled&&motorEnabled&&memoryDialogAction){const target=memoryDialogAction;if(saving){if(controller.positions.C!==target.C||controller.positions.L!==target.L){status('Save cancelled','Current positions changed. Review the save again.',true);}else if(controller.deviceBank!==target.bank){pendingDestinationSave={...target};requestHardwareAction('selectBank',{bank:target.bank},'Selecting destination Bank '+target.bank,7000);}else requestHardwareAction('saveMemory',{bank:target.bank,slot:target.slot,rfOff:false},'Saving Bank '+target.bank+' · Memory '+target.slot,12000);}else if(controller.deviceBank===target.bank){requestHardwareAction('recall',{...target,rfOff:true},'Recalling Bank '+target.bank+' · Slot '+target.slot,182000);}}$('memoryDialog').close();};
function requestHardwareAction(action,args,label,timeout){if(!memoryEnabled||!controller.connected||controller.busy)return;busyOperation=action;controller.busy=true;status(label+'…','Waiting for controller confirmation. No retry; disconnect does not stop movement.');render();postUSB({action,request:usbRequest,id:++motorCommandID,...args});motorAckTimer=setTimeout(()=>{if(controller.busy){const request=++usbRequest;postUSB({action:'disconnect',request});controller.connected=false;resetUSBPositions();status('Controller confirmation missing','Connection closed; verify physical state. No retry or stop command sent.',true);render();}},timeout);}

function setMemoryConfirmationRF(show){$('memoryRFLabel').hidden=!show;$('memoryRF').required=show;$('memoryMovementNote').hidden=!show;}
$('memoryRF').onchange=()=>{
 if(controller.mode!=='bridge'||memoryDialogAction?.action!=='recall')return;
 recallRFOffChecked=$('memoryRF').checked;
 window.webkit?.messageHandlers?.presentation?.postMessage({recallRFOff:recallRFOffChecked});
};
function updateDestinationSlots(){const bank=Number($('destinationBank').value);const old=$('destinationSlot').value;$('destinationSlot').replaceChildren();for(let slot=1;slot<=8;slot++){const option=document.createElement('option');option.value=String(slot);const names=controller.mode==='bridge'?bridgeMemoryLabels():controller.labels;option.textContent='Memory '+slot+' · '+(names[(bank-1)*8+slot-1]||'Unnamed');$('destinationSlot').append(option);}$('destinationSlot').value=old||'1';}
$('destinationBank').onchange=updateDestinationSlots;
$('cancelDestination').onclick=()=>$('destinationDialog').close();
function openHardwareSave(){if($('save').disabled)return;$('destinationBank').disabled=false;$('destinationPositions').textContent='Current capacitor: '+fmt(controller.positions.C)+' steps · Inductor: '+fmt(controller.positions.L)+' steps.';$('destinationBank').value=String(controller.deviceBank||controller.bank);updateDestinationSlots();$('destinationSlot').value=String(selected>=0?selected%8+1:1);$('destinationDialog').showModal();}
$('destinationForm').onsubmit=e=>{e.preventDefault();if(controller.mode==='bridge'){reviewBridgeSave();return;}if(controller.mode!=='usb'||!controller.connected||controller.busy||!motorEnabled||!memoryEnabled)return;const bank=Number($('destinationBank').value),slot=Number($('destinationSlot').value);if(![1,2].includes(bank)||!Number.isInteger(slot)||slot<1||slot>8)return;memoryDialogAction={bank,slot,save:true,C:controller.positions.C,L:controller.positions.L};setMemoryConfirmationRF(false);$('memoryDialogTitle').textContent='Overwrite Bank '+bank+' · Memory '+slot+'?';$('memoryDialogDescription').textContent='Replace '+(controller.labels[(bank-1)*8+slot-1]||'Unnamed memory')+' with capacitor '+fmt(controller.positions.C)+' and inductor '+fmt(controller.positions.L)+' steps. This will overwrite the preset currently stored in that memory.';$('memorySubmit').textContent='Overwrite and save';$('destinationDialog').close();$('memoryDialog').showModal();};


if(window.atuPresentation){setView(["full","compact","mini"].includes(window.atuPresentation.view)?window.atuPresentation.view:"full");setTheme(window.atuPresentation.light===true);}

window.applySettingsBackup=settings=>{if(controller.mode==='usb'&&(controller.connected||usbOpening))return;controller.labels=[...settings.memoryLabels];persistLabels();memoryEnabled=false;motorEnabled=false;setView(settings.view);setTheme(settings.light);render();status('Settings imported','16 memory names and presentation restored. Hardware presets unchanged.');};

window.setDemoMode=enabled=>{
 if(controller.busy||bridgeJogPending||bridgeNamePending){status('Wait for the current operation','Change modes only when the tuner is idle.',true);return;}
 if(enabled&&(controller.connected&&controller.mode==='usb'||usbOpening)){status('Disconnect USB first','Demo Mode is available after disconnecting the controller.',true);return;}
 const returnSource=bridgePreferred?'bridge':'usb';
 selectSource(enabled?'simulation':returnSource);
 if(enabled){$('sourceSubtitle').textContent='';document.title='ATU4K Control · Demo';status('Demo Mode','No hardware control. Use Settings → Exit Demo Mode to return to the selected connection.');}
};
let bridgePreferred=window.atuStationConnection?.bridge===true;
if(!bridgePreferred||startupMotorAddress!==window.atuStationConnection?.address)startupMotorAddress='';
$('bridgeAddressMode').value=bridgeAddressMode;
$('bridgeAddress').value=window.atuStationConnection?.address||'';
$('sourceMode').onchange=()=>{
 startupMotorAddress='';
 bridgePreferred=$('sourceMode').value==='bridge';
 selectSource($('sourceMode').value,true);
};
window.setDemoMode(false);
if(bridgePreferred&&$('bridgeAddress').value.trim())toggleBridge();

function openDemoRecall(slot){memoryDialogAction={demo:true,slot};setMemoryConfirmationRF(false);$('memoryDialogTitle').textContent='Recall demo memory '+(slot+1)+'?';$('memoryDialogDescription').textContent='Load '+(controller.labels[slot]||'this preset')+' in Demo Mode. No hardware control.';$('memorySubmit').textContent='OK';$('memoryDialog').showModal();}

function captureDXCState(){
 const s=controller.snapshot();
 if(s.mode==='bridge'){
  const connected=bridgeMonitoring&&bridgeReading.status==='live';
  const cached=bridgeLastKnown.address===$('bridgeAddress').value.trim()?bridgeLastKnown:{};
  const names=bridgeMemoryLabels();
  return {
   mode:s.mode,request:bridgeRequest,connected,motorEnabled:Boolean(bridgeJogPositions),memoryEnabled:bridgeCanUseMemories(),
   busy:Boolean(bridgeJogPending)||bridgeNamePending,operation:bridgeJogPending?.memory?.action??null,receipt:dxcReceipt,
   bank:connected?bridgeReading.bank:null,slot:connected?bridgeReading.slot??null:null,
   positions:{C:connected?bridgeAxisReading('C')??null:null,L:connected?bridgeAxisReading('L')??null:null},
   lastKnown:{C:bridgeSavedReading('C')??cached.capacitor_steps??null,L:bridgeSavedReading('L')??cached.inductor_steps??null},
   labels:Array.from({length:16},(_,index)=>names[index]??''),
   message:connected?'':bridgeLabels[bridgeReading.status]||'ATU4K status unavailable',
  };
 }
 return {mode:s.mode,request:usbRequest,connected:s.connected&&s.mode==='usb',motorEnabled,memoryEnabled,busy:s.busy,operation:busyOperation,bank:controller.deviceBank,slot:controller.deviceMemory,positions:s.positions,lastKnown,labels:s.labels,receipt:dxcReceipt};
}
window.captureDXCState=captureDXCState;
function publishDXCState(){window.webkit?.messageHandlers?.dxcState?.postMessage(captureDXCState());}
function receiveDXCBridgeAction(value){
 if(value.request!==bridgeRequest||!bridgeMonitoring||!bridgeCanUseMemories()||bridgeJogPending||bridgeNamePending||
    value.expected_bank!==bridgeReading.bank||![1,2].includes(value.bank))return false;
 if(value.action==='recall'&&(!bridgeJogPositions||value.rf_off!==true||value.bank!==bridgeReading.bank||
    value.expected_slot!==(bridgeReading.slot??null)||!Number.isInteger(value.slot)||value.slot<1||value.slot>8))return false;
 dxcReceipt={id:value.id,status:'pending'};
 if(value.action==='selectBank'){
  if(value.bank===bridgeReading.bank){dxcReceipt.status='complete';publishDXCState();}
  else requestBridgeMemory({action:'bank',target_bank:value.bank},null,value.id);
 }else{
  requestBridgeMemory({action:'recall',target_bank:value.bank,target_slot:value.slot,
   capacitor_steps:bridgeJogPositions.C,inductor_steps:bridgeJogPositions.L,rf_off:true},null,value.id);
 }
 return true;
}
window.receiveDXCAction=value=>{
 if((value.mode&&value.mode!==controller.mode)||!['selectBank','recall'].includes(value.action))return false;
 if(controller.mode==='bridge')return receiveDXCBridgeAction(value);
 if(value.request!==usbRequest||controller.mode!=='usb'||!controller.connected||controller.busy||!memoryEnabled||value.expected_bank!==controller.deviceBank)return false;
 if(value.action==='recall'&&(!motorEnabled||value.bank!==controller.deviceBank))return false;
 dxcReceipt={id:value.id,status:'pending',message:'Waiting for controller'};
 if(value.action==='selectBank'&&value.bank===controller.deviceBank){dxcReceipt.status='complete';publishDXCState();return true;}
 requestHardwareAction(value.action,{bank:value.bank,...(value.action==='recall'?{slot:value.slot,rfOff:true}:{})},value.action==='recall'?'DXC recall memory '+value.slot:'DXC select Bank '+value.bank,value.action==='recall'?182000:7000);
 return true;
};
// DXC requests a fresh software snapshot; USB events also publish changes.
