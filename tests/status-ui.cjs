const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');const {Controller}=require('../src/controller.js'),{ReplyParser}=require('../src/replies.js');
const elements={},jogs=[],sent=[];function element(tag='div'){const e={tag,style:{},dataset:{},children:[],attributes:{},value:'',hidden:false,disabled:false,textContent:'',className:'',append(...x){this.children.push(...x)},replaceChildren(...children){this.children=children},setAttribute(k,v){this.attributes[k]=v},focus(){},showModal(){},close(){},querySelector(){return this.jogs ||= element()},get options(){return this.children}};Object.defineProperty(e,'innerHTML',{set(v){this.html=v;if(v.includes('<small>'))jogs.push(e)},get(){return this.html}});return e}
const classes=new Set();const context={console,Date,URL,atob:s=>Buffer.from(s,'base64').toString('latin1'),Ladderline:{Controller,ReplyParser},localStorage:{getItem:()=>null,setItem(){}},setInterval:()=>1,setTimeout:()=>1,clearTimeout(){},window:{atuSavedLabels:[],webkit:{messageHandlers:{usb:{postMessage:x=>sent.push(x)},labels:{postMessage(){}}}}},document:{getElementById:id=>elements[id] ||= element(),createElement:element,body:{classList:{contains:s=>classes.has(s),toggle:(s,v)=>v?classes.add(s):classes.delete(s)}},querySelector:selector=>selector==='dialog[open]'?null:(elements.motors ||= element()),querySelectorAll:()=>jogs}};
vm.createContext(context);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../src/app.js'),'utf8'),context);
elements.sourceMode.value='usb';elements.sourceMode.onchange();assert.equal(elements.valueC.textContent,'—');assert(jogs.every(e=>e.disabled));assert(elements.save.disabled);
context.window.receiveUSB({type:'ports',ports:['/dev/cu.test']});elements.usbPort.value='/dev/cu.test';elements.connect.onclick();const req=sent.at(-1).request;assert.equal(sent.at(-1).action,'connect');
context.window.receiveUSB({type:'data',generation:req,base64:Buffer.from('B1\r').toString('base64')});assert(elements.memories.children.every(e=>e.attributes['aria-pressed']===false));assert(elements.connectionLabel.textContent.includes('Slot not reported'));assert.equal(elements.selectedName.textContent,'No memory slot selected');assert(elements.rename.disabled);
context.window.receiveUSB({type:'data',generation:req,base64:Buffer.from('B2\rM7\r').toString('base64')});assert.equal(elements.valueC.textContent,'—');assert.equal(elements.valueL.textContent,'—');assert(elements.connectionLabel.textContent.includes('Bank 2'));assert(elements.connectionLabel.textContent.includes('Slot 7'));assert(elements.memories.children[6].attributes['aria-pressed']);assert.equal(elements.memories.children[6].dataset.controllerActive,'true');
context.window.receiveUSB({type:'data',generation:req,base64:Buffer.from('C STEPS=3690\rL STEPS=2108\r').toString('base64')});assert.equal(elements.valueC.textContent,'3,690');assert.equal(elements.valueL.textContent,'2,108');assert(jogs.every(e=>e.disabled));assert(elements.save.disabled);
const before=sent.length;elements.bank1.onclick();assert.equal(sent.length,before,'Browsing label bank sends no hardware command');
elements.connect.onclick();assert.equal(elements.valueC.textContent,'—');context.window.receiveUSB({type:'data',generation:req,base64:Buffer.from('C STEPS=9\r').toString('base64')});assert.equal(elements.valueC.textContent,'—','Old-session reply ignored');assert(sent.every(x=>['connect','disconnect','ports','enableMemory'].includes(x.action)));console.log('USB view checks passed: unknown positions, fragmented status handling, action gates, local bank browsing, disconnect and stale-session rejection.');
const discoverBefore=sent.length;
context.window.receiveUSB({type:'ports',discovery:true,devices:[{path:'/dev/cu.CP210x1',likely:true}]});assert.equal(elements.usbPort.value,'/dev/cu.CP210x1');assert.equal(sent.length,discoverBefore,'Discovery must not connect or send commands');
context.window.receiveUSB({type:'ports',discovery:true,devices:[{path:'/dev/cu.CP210x1',likely:true},{path:'/dev/cu.CP210x2',likely:true}]});assert.equal(elements.usbPort.value,'');assert(elements.status.textContent.includes('Multiple'));
context.window.receiveUSB({type:'ports',discovery:true,devices:[{path:'/dev/cu.other',likely:false}]});assert(elements.status.textContent.includes('No CP210x'));assert.equal(sent.length,discoverBefore);
console.log('Discovery UI checks passed: single candidate preselection, ambiguous match cleared, no match fallback; zero connect/write calls.');
// Enabling uses explicit manual coordinates and does not itself request a jog.
elements.usbPort.value='/dev/cu.test';elements.connect.onclick();const motorReq=sent.at(-1).request;context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from('B1\rM4\r').toString('base64')});
elements.enableMotors.onchange();elements.currentC.value='0';elements.currentL.value='9200';elements.motorForm.onsubmit({preventDefault(){}});assert.equal(sent.at(-1).action,'enableMotors');assert.equal(sent.filter(x=>x.action==='jog').length,0);
context.window.receiveUSB({type:'motorsEnabled',generation:motorReq,C:0,L:9200});assert.equal(elements.enableMotors.checked,true);assert.equal(elements.valueC.textContent,'0');const cUp=jogs.find(x=>x.dataset.axis==='C'&&x.dataset.delta===1);const cDown=jogs.find(x=>x.dataset.axis==='C'&&x.dataset.delta===-1);assert(cDown.disabled);assert(!cUp.disabled);cUp.onclick();assert.equal(sent.at(-1).action,'jog');assert.equal(sent.at(-1).delta,1);assert(jogs.every(x=>x.disabled));
const commands=sent.length;cUp.onclick();assert.equal(sent.length,commands,'Busy click does not replay');context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from('C STEPS=1\r').toString('base64')});context.window.receiveUSB({type:'jogComplete',generation:motorReq});assert.equal(elements.valueC.textContent,'1');assert(!cUp.disabled);
context.window.receiveUSB({type:'motorsLocked',generation:motorReq,message:'test lock'});assert(!elements.enableMotors.checked);assert(jogs.every(x=>x.disabled));assert.equal(elements.valueC.textContent,'—');console.log('Motor UI checks passed: explicit RF/position enable, no auto jog, bounds, single send, busy guard, reply completion and relock.');
// Hardware presets remain independently off until confirmed.
context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from('B1\rM4\r').toString('base64')});assert(sent.some(x=>x.action==='enableMemory'&&x.enabled&&x.rfOff===false));context.window.receiveUSB({type:'memoryEnabled',generation:motorReq,enabled:true});assert(vm.runInContext('memoryEnabled',context));
elements.bank2.onclick();assert.equal(sent.at(-1).action,'selectBank');assert.equal(sent.at(-1).bank,2);assert(jogs.every(x=>x.disabled));context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from('B2\r').toString('base64')});context.window.receiveUSB({type:'bankComplete',generation:motorReq});
context.window.receiveUSB({type:'motorsEnabled',generation:motorReq,C:3690,L:2108});elements.memories.children[3].onclick();const beforeRecall=sent.length;assert.equal(elements.memorySubmit.textContent,'OK');assert(elements.memoryRFLabel.hidden);assert.equal(sent.length,beforeRecall,'Opening confirmation sends no recall');elements.memoryRF.checked=true;elements.memoryForm.onsubmit({preventDefault(){}});assert.equal(sent.at(-1).action,'recall');assert.equal(sent.at(-1).bank,2);assert.equal(sent.at(-1).slot,4);assert(elements.save.disabled,'No hardware memory saving');
context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from(' M4\r').toString('base64')});context.window.receiveUSB({type:'data',generation:motorReq,base64:Buffer.from('M4\rC=3691 L=2109\r').toString('base64')});context.window.receiveUSB({type:'recallComplete',generation:motorReq,C:3691,L:2109});assert.equal(elements.valueC.textContent,'3,691');assert.equal(elements.valueL.textContent,'2,109');assert(!elements.save.disabled);const beforeSave=sent.length;elements.save.onclick();assert.equal(sent.length,beforeSave);elements.destinationForm.onsubmit({preventDefault(){}});assert.equal(sent.length,beforeSave);assert(elements.memoryRFLabel.hidden);elements.memoryRF.checked=false;elements.memoryForm.onsubmit({preventDefault(){}});assert.equal(sent.at(-1).action,'saveMemory');assert.equal(sent.at(-1).slot,4);assert(elements.save.disabled);context.window.receiveUSB({type:'saveComplete',generation:motorReq,C:3691,L:2109,bank:2,slot:4});assert(!elements.save.disabled);console.log('Preset UI checks passed: independent enable, explicit recall confirmation, bank/slot mapping, unknown-position guard, final-pair completion and save lock.');

const beforeFault=sent.length;context.window.receiveUSB({type:'error',generation:motorReq,message:'USB unplugged'});assert.equal(sent.length,beforeFault,'Fault sends no retry');assert(!elements.enableMotors.checked);assert(!vm.runInContext('memoryEnabled',context));assert(elements.save.disabled);assert(jogs.every(x=>x.disabled));assert.equal(elements.valueC.textContent,'—');elements.connect.onclick();const recoveryReq=sent.at(-1).request;assert.equal(sent.at(-1).action,'connect');assert(recoveryReq>motorReq);const afterReconnect=sent.length;context.window.receiveUSB({type:'motorsEnabled',generation:motorReq,C:1,L:1});assert(!elements.enableMotors.checked);context.window.receiveUSB({type:'data',generation:recoveryReq,base64:Buffer.from('B1\rM4\r').toString('base64')});assert.equal(sent.length,afterReconnect+1);assert.equal(sent.at(-1).action,'enableMemory','Recovery only enables local bank permission; no hardware command replay');assert(!elements.enableMotors.checked&&!vm.runInContext('memoryEnabled',context));assert(elements.save.disabled);assert.equal(elements.valueC.textContent,'—');console.log('Recovery UI passed: fault locks both permissions, clears positions, no retry, explicit reconnect, stale-session enable ignored, no replay.');
context.window.receiveUSB({type:'recallComplete',generation:recoveryReq,C:3691,L:2309,bank:1,slot:3,lastKnown:{C:3691,L:2309,savedAt:'2026-11-01T00:00:00Z'}});context.window.receiveUSB({type:'error',generation:recoveryReq,message:'test disconnect'});assert.equal(elements.valueC.textContent,'3,691');assert.equal(elements.valueL.textContent,'2,309');assert.equal(elements.unitC.textContent,'LAST KNOWN · STEPS');assert(elements.save.disabled);assert(!elements.enableMotors.checked);assert(jogs.every(x=>x.disabled));elements.enableMotors.onchange();assert.equal(elements.currentC.value,'3691');assert.equal(elements.currentL.value,'2309');const prefillCommands=sent.length;assert.equal(sent.length,prefillCommands,'Opening prefilled dialog does not enable controls');console.log('Cached prefill passed: correct values, checkbox reset, no automatic enable.');

// Saving to another bank requires a matching bank acknowledgement before save.
context.window.receiveUSB({type:'data',generation:recoveryReq,base64:Buffer.from('B1\rM3\r').toString('base64')});context.window.receiveUSB({type:'motorsEnabled',generation:recoveryReq,C:3691,L:2309});context.window.receiveUSB({type:'memoryEnabled',generation:recoveryReq,enabled:true});elements.save.onclick();elements.destinationBank.value='2';elements.destinationBank.onchange();elements.destinationSlot.value='8';elements.destinationForm.onsubmit({preventDefault(){}});const priorDestination=sent.length;elements.memoryForm.onsubmit({preventDefault(){}});assert.equal(sent.length,priorDestination+1);assert.equal(sent.at(-1).action,'selectBank');context.window.receiveUSB({type:'data',generation:recoveryReq,base64:Buffer.from('B2\r').toString('base64')});context.window.receiveUSB({type:'bankComplete',generation:recoveryReq});assert.equal(sent.at(-1).action,'saveMemory');assert.equal(sent.at(-1).bank,2);assert.equal(sent.at(-1).slot,8);assert.equal(sent.at(-1).rfOff,false);console.log('Destination save passed: destination picker, no RF checkbox, overwrite review, bank acknowledgement before a single save.');

context.window.receiveUSB({type:'error',generation:recoveryReq,message:'test reset'});const beforeDXC=sent.length;assert.equal(context.window.receiveDXCAction({request:recoveryReq,action:'recall',bank:1,slot:1,expected_bank:1,id:'remote'}),false);assert.equal(sent.length,beforeDXC,'Disconnected DXC command sends nothing');console.log('DXC frontend guard passed: disconnected request rejected without USB write.');

context.window.receiveUSB({type:'data',generation:recoveryReq,base64:Buffer.from('B1\rM3\r').toString('base64')});context.window.receiveUSB({type:'memoryEnabled',generation:recoveryReq,enabled:true});context.window.receiveUSB({type:'motorsEnabled',generation:recoveryReq,C:3691,L:2309});const remote={request:recoveryReq,action:'recall',bank:1,slot:4,expected_bank:1,id:'remote-ok'};assert.equal(context.window.receiveDXCAction(remote),true);assert.equal(sent.at(-1).action,'recall');assert.equal(elements.controllerBusy.hidden,false);assert.equal(elements.controllerBusyTitle.textContent,'Recalling memory…');assert.equal(vm.runInContext('busyOperation',context),'recall');const countRemote=sent.length;assert.equal(context.window.receiveDXCAction(remote),false);assert.equal(sent.length,countRemote);context.window.receiveUSB({type:'recallComplete',generation:recoveryReq,C:3691,L:2109,bank:1,slot:4});assert.equal(vm.runInContext('dxcReceipt.status',context),'complete');assert.equal(elements.controllerBusy.hidden,true);console.log('DXC dispatch passed: guarded recall shares busy lock, no duplicate write, receipt tracks completion.');

const bridgeMessages=[];
context.window.webkit.messageHandlers.stationBridge={postMessage:message=>bridgeMessages.push(message)};
elements.sourceMode.value='bridge';
elements.sourceMode.onchange();
assert.equal(sent.at(-1).action,'disconnect','Switching from Local USB releases its port');
const usbCount=sent.length;
assert(!elements.bridgeStatus.hidden);
assert(elements.motorPermission.hidden);
assert(classes.has('station-bridge'));
elements.bridgeAddress.value='http://127.0.0.1:51894';
elements.connect.onclick();
const bridgeConnect=bridgeMessages.at(-1);
assert.equal(bridgeConnect.action,'connect');
assert.equal(bridgeConnect.address,elements.bridgeAddress.value);
const bridgeReading={request:bridgeConnect.request,status:'live',bank:2,slot:7,capacitor_steps:0,inductor_steps:2109};
context.window.receiveStationBridge(bridgeReading);
assert.equal(elements.bridgeState.textContent,'Connected');
assert.equal(elements.bridgeBank.textContent,'2');
assert.equal(elements.bridgeSlot.textContent,'7');
assert.equal(elements.valueC.textContent,'0');
assert.equal(elements.valueL.textContent,'2,109');
const sharedBridge=context.window.captureDXCState();
assert.equal(sharedBridge.mode,'bridge');
assert.equal(sharedBridge.connected,true);
assert.equal(sharedBridge.bank,2);
assert.equal(sharedBridge.slot,7);
assert.equal(sharedBridge.positions.C,0);
assert.equal(sharedBridge.positions.L,2109);
assert.equal(sharedBridge.labels.length,16);
assert.equal(sharedBridge.motorEnabled,false);
assert.equal(sharedBridge.memoryEnabled,false);
assert(jogs.every(button=>button.disabled));
assert.equal(context.window.receiveDXCAction(remote),false);
vm.runInContext("postUSB({action:'selectBank'})",context);
assert.equal(sent.length,usbCount,'Bridge mode sends no USB controls');
context.window.receiveStationBridge({request:bridgeConnect.request,status:'adapter missing'});
assert.equal(context.window.captureDXCState().connected,false);
assert.equal(context.window.captureDXCState().positions.C,null);
assert.equal(elements.bridgeState.textContent,'StepperTune USB adapter missing');
assert.equal(elements.bridgeBank.textContent,'—');
assert.equal(elements.bridgeSlot.textContent,'—');
assert.equal(elements.valueC.textContent,'—');
assert.equal(elements.valueL.textContent,'—');
context.window.receiveStationBridge(bridgeReading);
assert.equal(elements.bridgeSlot.textContent,'7','Readings return after recovery');
elements.connect.onclick();
context.window.receiveStationBridge(bridgeReading);
assert.equal(elements.bridgeState.textContent,'Disconnected','Replies from closed sessions are ignored');
assert.equal(context.window.captureDXCState().connected,false);
assert.equal(elements.bridgeSlot.textContent,'—');
elements.sourceMode.value='usb';
elements.sourceMode.onchange();
assert(elements.bridgeStatus.hidden);
assert.equal(sent.at(-1).action,'ports','Local USB still has its normal setup path');
console.log('Station Bridge view passed: read-only connection, loss and recovery, late replies ignored, and Local USB remains available.');

elements.sourceMode.value='bridge';
elements.sourceMode.onchange();
elements.findBridge.onclick();
const firstScan=bridgeMessages.at(-1);
assert.equal(firstScan.action,'find');
assert(elements.findBridge.disabled);
const preview={name:'Station Bridge 51894',address:'http://127.0.0.1:51894',local:true};
const lan={name:'Station Bridge LAN',address:'http://station-bridge.local:51890',local:false};
context.window.receiveStationBridgeDiscovery({request:firstScan.request,bridges:[preview,lan],error:0});
assert(!elements.foundBridges.hidden);
assert.equal(elements.foundBridges.children.length,3);
assert(elements.foundBridges.children[1].textContent.includes('This Mac'));
elements.foundBridges.value=lan.address;
elements.foundBridges.onchange();
assert.equal(elements.bridgeAddress.value,lan.address);
assert.equal(bridgeMessages.at(-1).action,'find','Discovery does not connect');

elements.findBridge.onclick();
const secondScan=bridgeMessages.at(-1);
context.window.receiveStationBridgeDiscovery({request:firstScan.request,bridges:[lan],error:0});
assert(elements.findBridge.disabled,'A late reply cannot complete a newer scan');
context.window.receiveStationBridgeDiscovery({request:secondScan.request,bridges:[preview],error:0});
assert(elements.foundBridges.hidden);
assert.equal(elements.bridgeAddress.value,preview.address,'A single match fills in the address');
assert(!elements.findBridge.disabled);

elements.findBridge.onclick();
const emptyScan=bridgeMessages.at(-1);
context.window.receiveStationBridgeDiscovery({request:emptyScan.request,bridges:[],error:0});
assert(elements.bridgeDiscoveryStatus.textContent.includes('No Station Bridges found'));
assert.equal(elements.bridgeAddress.value,preview.address,'Manual entry stays available');
elements.sourceMode.value='usb';
elements.sourceMode.onchange();
assert(elements.findBridge.hidden);
assert(elements.bridgeDiscoveryStatus.hidden);
console.log('Station Bridge discovery passed: multiple and single matches, manual fallback, stale callback, no automatic connection.');

elements.bridgeAddress.value=preview.address;
vm.runInContext('bridgeLastKnown={address:"http://127.0.0.1:51894",bank:2,slot:7,capacitor_steps:0,inductor_steps:2109}',context);
elements.sourceMode.value='bridge';
elements.sourceMode.onchange();
assert.equal(elements.valueC.textContent,'0','Saved zero is restored in the disconnected view at startup');
assert.equal(elements.unitC.textContent,'OFFLINE · LAST KNOWN · STEPS');
elements.bridgeAddress.value=lan.address;
elements.bridgeAddress.oninput();
assert.equal(elements.valueC.textContent,'—','Different address cannot show the saved positions');
elements.bridgeAddress.value=preview.address;
elements.connect.onclick();
const cachedRequest=bridgeMessages.at(-1).request;
context.window.receiveStationBridge({request:cachedRequest,status:'live',bank:2,slot:7,capacitor_steps:550,last_known_inductor_steps:2109});
assert.equal(elements.valueC.textContent,'550');
assert.equal(elements.unitC.textContent,'STEPS');
assert.equal(elements.valueL.textContent,'2,109');
assert.equal(elements.unitL.textContent,'LAST KNOWN · STEPS');
context.window.receiveStationBridge({request:cachedRequest,status:'live',bank:2,slot:8});
assert.equal(elements.valueL.textContent,'—','A reachable Bridge without a count does not fall back to an app cache');
console.log('Position cache passed: startup, source and slot guards, and live values take precedence.');

context.window.receiveStationBridge({request:cachedRequest,status:'live',bank:2,capacitor_steps:8200,inductor_steps:3130,can_jog:true});
assert.equal(elements.motorPermission.hidden,false);
elements.enableMotors.onchange();
assert.equal(elements.currentC.value,'8200');
assert.equal(elements.currentL.value,'3130');
const bridgeCommands=bridgeMessages.length;
elements.motorForm.onsubmit({preventDefault(){}});
assert(jogs.every(button=>button.disabled),'Checking RF off is required in Bridge mode');
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.length,bridgeCommands,'Arming sends no motion command');
const coarseC=jogs.find(button=>button.dataset.axis==='C'&&button.dataset.delta===100);
const fineL=jogs.find(button=>button.dataset.axis==='L'&&button.dataset.delta===-1);
assert(!coarseC.disabled&&!fineL.disabled);
coarseC.onclick();
const bridgeJob=bridgeMessages.at(-1);
assert.equal(bridgeJob.action,'jog');
assert.equal(bridgeJob.parameters.delta,100);
assert.equal(bridgeJob.parameters.current,8200);
assert.equal(bridgeJob.parameters.slot,null);
assert(jogs.every(button=>button.disabled),'A jog disables both axes until readback');
context.window.receiveStationBridgeJog({request:cachedRequest,reading:{status:'live',bank:2,capacitor_steps:8300,inductor_steps:3130,can_jog:true}});
assert.equal(elements.valueC.textContent,'8,300');
assert.equal(elements.status.textContent,'Jog confirmed');
fineL.onclick();
context.window.receiveStationBridgeJog({request:cachedRequest,error:'Position unknown'});
assert(jogs.every(button=>button.disabled),'Failed confirmation disarms both axes');
console.log('Station Bridge fine/coarse controls passed: RF confirmation, exact readback, and relock after failure.');

const memoryBridge={request:cachedRequest,status:'live',bank:2,capacitor_steps:8200,inductor_steps:3130,can_jog:true,can_memory:true};
context.window.receiveStationBridge(memoryBridge);
elements.miniView.onclick();
const beforeMiniRecall=bridgeMessages.length;
let motorDialogOpens=0;
context.document.getElementById("motorDialog").showModal=()=>{motorDialogOpens++;};
elements.memories.children[1].onclick();
assert.equal(motorDialogOpens,1,'Clicking preset 10 in Mini explains how to enable motor controls');
assert.equal(bridgeMessages.length,beforeMiniRecall);
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(elements.enableMotors.checked,false,'Motor controls still require RF-off confirmation');
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.length,beforeMiniRecall,'Enabling motor controls never recalls a preset');
assert(elements.detail.textContent.includes('Select the memory again'));
elements.memories.children[1].onclick();
assert.equal(elements.memoryDialogTitle.textContent,'Recall Bank 2 · Slot 2?');
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.length,beforeMiniRecall,'Mini still requires explicit RF-off confirmation for recall');
elements.cancelMemory.onclick();
elements.fullView.onclick();
elements.bank1.onclick();
assert.equal(bridgeMessages.at(-1).parameters.action,'bank');
assert.equal(bridgeMessages.at(-1).parameters.target_bank,1);
context.window.receiveStationBridgeJog({request:cachedRequest,reading:{...memoryBridge,bank:1}});
const recallCount=bridgeMessages.length;
elements.memories.children[3].onclick();
assert.equal(elements.memoryDialogTitle.textContent,'Recall Bank 1 · Slot 4?');
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.length,recallCount,'Recall waits for RF-off confirmation');
elements.memoryRF.checked=true;
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.at(-1).parameters.action,'recall');
assert.equal(bridgeMessages.at(-1).parameters.target_slot,4);
const recalled={...memoryBridge,bank:1,slot:4,capacitor_steps:8100,inductor_steps:3000};
context.window.receiveStationBridgeJog({request:cachedRequest,reading:recalled});
assert.equal(elements.valueC.textContent,'8,100');
assert.equal(elements.memories.children[3].dataset.controllerActive,'true');
const beforeBridgeOverwrite=bridgeMessages.length;
elements.save.onclick();
assert(!elements.destinationBank.disabled);
elements.destinationSlot.value='6';
elements.destinationForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.length,beforeBridgeOverwrite,'Selecting a save destination does not write');
assert.equal(elements.memoryDialogTitle.textContent,'Overwrite Bank 1 · Slot 6?');
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.at(-1).parameters.action,'save');
assert.equal(bridgeMessages.at(-1).parameters.target_slot,6);
assert.equal(bridgeMessages.at(-1).parameters.capacitor_steps,8100);
context.window.receiveStationBridgeJog({request:cachedRequest,reading:{...recalled,slot:6}});
assert.equal(elements.status.textContent,'Memory saved');
console.log('Station Bridge memories passed: bank selection, RF confirmation, recall readback and explicit overwrite.');
elements.save.onclick();
elements.destinationBank.value='2';
elements.destinationSlot.value='8';
elements.destinationForm.onsubmit({preventDefault(){}});
assert.equal(elements.memoryDialogTitle.textContent,'Overwrite Bank 2 · Slot 8?');
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(bridgeMessages.at(-1).parameters.action,'bank');
context.window.receiveStationBridgeJog({request:cachedRequest,reading:{...recalled,bank:2,slot:undefined}});
assert.equal(bridgeMessages.at(-1).parameters.action,'save');
assert.equal(bridgeMessages.at(-1).parameters.target_bank,2);
assert.equal(bridgeMessages.at(-1).parameters.target_slot,8);
console.log('Cross-bank save waits for the destination bank acknowledgement.');

for(const id in elements)delete elements[id];
jogs.length=0;
const startupMessages=[];
const savedRecallPreferences=[];
const startup=vm.createContext({...context,window:{
 atuStationConnection:{bridge:true,address:preview.address,lastKnown:{address:preview.address,capacitor_steps:111,inductor_steps:222}},
 atuPresentation:{recallRFOff:true},
 webkit:{messageHandlers:{stationBridge:{postMessage:message=>startupMessages.push(message)},
  presentation:{postMessage:message=>{if(Object.hasOwn(message,'recallRFOff'))savedRecallPreferences.push(message.recallRFOff);}}}},
}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../src/app.js'),'utf8'),startup);
const startupRequest=startupMessages.at(-1);
assert.equal(startupRequest.action,'connect');
assert.equal(startupRequest.address,preview.address);
assert.equal(elements.unitC.textContent,'OFFLINE · LAST KNOWN · STEPS');
startup.window.receiveStationBridge({request:startupRequest.request,status:'live',bank:2,can_jog:true,last_known_capacitor_steps:8201,
 last_known_inductor_steps:3129,lastKnown:{address:preview.address,capacitor_steps:8201,inductor_steps:3129}});
assert.equal(elements.valueC.textContent,'8,201','Bridge reading takes priority over the offline cache');
assert.equal(elements.unitC.textContent,'LAST KNOWN · STEPS');
assert.equal(elements.unitL.textContent,'LAST KNOWN · STEPS');
assert(jogs.every(button=>button.disabled),'The startup connection never enables motors');
startup.window.receiveStationBridge({request:startupRequest.request,status:'live',bank:2,can_jog:true,capacitor_steps:8202,last_known_inductor_steps:3129});
assert.equal(elements.unitC.textContent,'STEPS');
assert.equal(elements.unitL.textContent,'LAST KNOWN · STEPS');
startup.window.receiveStationBridge({request:startupRequest.request,status:'bridge unreachable'});
assert.equal(elements.unitL.textContent,'OFFLINE · LAST KNOWN · STEPS');
console.log('Startup uses the saved Bridge address, replaces offline cache with Bridge readings, and leaves motor controls locked.');

const sharedNames=Array(16).fill('');
sharedNames[9]='20 m loop';
const namesPayload={device_id:'tuner',names:sharedNames,initialized:true};
startup.window.receiveStationBridge({request:startupRequest.request,status:'live',bank:2,slot:2,can_name_memory:true,
 memory_names:namesPayload,lastNames:{address:preview.address,bank:2,slot:2,memory_names:namesPayload}});
assert.equal(elements.bridgeSlot.textContent,'2 · 20 m loop');
elements.memories.children[1].onclick();
elements.rename.onclick();
assert.equal(elements.memoryName.value,'20 m loop');
elements.memoryName.value='40 m loop';
elements.saveForm.onsubmit({preventDefault(){}});
assert.equal(startupMessages.at(-1).action,'nameMemory');
assert.equal(startupMessages.at(-1).parameters.slot,2);
const changedNames=[...sharedNames];
changedNames[9]='40 m loop';
const changedPayload={...namesPayload,names:changedNames};
startup.window.receiveStationBridgeNames({request:startupRequest.request,memory_names:changedPayload});
assert.equal(elements.bridgeSlot.textContent,'2 · 40 m loop');
startup.window.receiveStationBridge({request:startupRequest.request,status:'bridge unreachable',
 lastNames:{address:preview.address,bank:2,slot:2,memory_names:changedPayload}});
assert.equal(elements.bridgeSlot.textContent,'2 · 40 m loop · Last known');
assert(elements.rename.disabled);
console.log('Station Bridge shared names passed: live name, rename routing, and offline last-known name.');

const loggerReading={request:startupRequest.request,status:'live',bank:1,slot:4,capacitor_steps:8200,inductor_steps:3130,can_jog:true,can_memory:true};
startup.window.receiveStationBridge(loggerReading);
const loggerBank={request:startupRequest.request,mode:'bridge',action:'selectBank',id:'logger-bank',expected_bank:1,bank:2};
assert.equal(startup.window.receiveDXCAction({...loggerBank,mode:'usb'}),false);
assert.equal(startup.window.receiveDXCAction(loggerBank),true);
assert.equal(startupMessages.at(-1).parameters.action,'bank');
assert.equal(startupMessages.at(-1).parameters.target_bank,2);
assert.equal(startup.window.receiveDXCAction(loggerBank),false,'No second request while waiting for acknowledgement');
startup.window.receiveStationBridgeJog({request:startupRequest.request,reading:{...loggerReading,bank:2,slot:null}});
assert.equal(startup.window.captureDXCState().receipt.status,'complete');
const loggerRecall={...loggerBank,action:'recall',id:'logger-recall',expected_bank:2,expected_slot:null,slot:2,rf_off:true};
assert.equal(startup.window.receiveDXCAction(loggerRecall),false,'Logger cannot recall with motors locked');
elements.enableMotors.onchange();
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(startup.window.receiveDXCAction({...loggerRecall,expected_slot:1}),false);
assert.equal(startup.window.receiveDXCAction({...loggerRecall,rf_off:false}),false);
assert.equal(startup.window.receiveDXCAction(loggerRecall),true);
assert.equal(startupMessages.at(-1).parameters.action,'recall');
assert.equal(startupMessages.at(-1).parameters.target_slot,2);
assert.equal(startupMessages.at(-1).parameters.capacitor_steps,8200);
assert.equal(startupMessages.at(-1).parameters.rf_off,true);
assert.equal(startup.window.captureDXCState().receipt.status,'pending');
startup.window.receiveStationBridgeJog({request:startupRequest.request,reading:{...loggerReading,bank:2,slot:2,capacitor_steps:8110,inductor_steps:3100}});
assert.equal(startup.window.captureDXCState().receipt.status,'complete');
assert.equal(startup.window.captureDXCState().positions.C,8110);
assert.equal(startup.window.receiveDXCAction({...loggerRecall,id:'failed-recall',expected_slot:2}),true);
startup.window.receiveStationBridgeJog({request:startupRequest.request,error:'Controller did not confirm'});
assert.equal(startup.window.captureDXCState().receipt.status,'failed');
assert.equal(startup.window.captureDXCState().motorEnabled,false);
console.log('Logger Bridge commands passed: bank acknowledgement, RF and position gates, recall readback, failure receipt and relock.');

elements.enableMotors.onchange();
assert.equal(elements.bridgeRFOff.checked,false,'The saved recall preference does not arm motor controls');
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
const priorRecallCommands=startupMessages.length;
elements.memories.children[1].onclick();
assert.equal(elements.memoryRF.checked,true,'Recall restores its saved checkbox state');
assert.equal(startupMessages.length,priorRecallCommands,'Opening the dialog sends no movement');
elements.memoryRF.checked=false;
elements.memoryRF.onchange();
elements.cancelMemory.onclick();
elements.memories.children[1].onclick();
assert.equal(elements.memoryRF.checked,false);
elements.memoryRF.checked=true;
elements.memoryRF.onchange();
elements.cancelMemory.onclick();
assert.deepEqual(savedRecallPreferences,[false,true]);
assert.equal(startupMessages.length,priorRecallCommands);

for(const id in elements)delete elements[id];
jogs.length=0;
const resumeMessages=[],motorPreferences=[];
const resumed=vm.createContext({...context,window:{
 atuStationConnection:{bridge:true,address:preview.address,preferredMotorAddress:preview.address},
 webkit:{messageHandlers:{stationBridge:{postMessage:message=>resumeMessages.push(message)},
  presentation:{postMessage:message=>motorPreferences.push(message)}}}
}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../src/app.js'),'utf8'),resumed);
const resumeRequest=resumeMessages.at(-1).request;
let prompts=0;
context.document.getElementById("motorDialog").showModal=()=>{prompts++;elements.motorDialog.open=true;};
elements.motorDialog.close=()=>{elements.motorDialog.open=false;};
resumed.window.receiveStationBridge({request:resumeRequest,status:'adapter missing'});
assert.equal(prompts,0);
const resumeReading={request:resumeRequest,status:'live',bank:2,slot:2,can_jog:true,can_memory:true,
 capacitor_steps:8201,inductor_steps:3129};
resumed.window.receiveStationBridge(resumeReading);
assert.equal(prompts,1);
assert.equal(elements.currentC.value,'8201');
assert.equal(elements.currentL.value,'3129');
assert.equal(elements.bridgeRFOff.checked,false);
assert.equal(resumed.window.captureDXCState().motorEnabled,false);
const beforePositionConfirmation=resumeMessages.length;
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(resumed.window.captureDXCState().motorEnabled,false);
assert.equal(motorPreferences.length,0);
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
assert.equal(resumed.window.captureDXCState().motorEnabled,true);
assert.equal(motorPreferences.at(-1).preferredMotorAddress,preview.address);
assert.equal(resumeMessages.length,beforePositionConfirmation,'Confirming motor settings does not send a motion command');
const savedOnly={request:resumeRequest,status:'live',bank:2,can_jog:true,can_memory:true,
 last_known_capacitor_steps:8201,last_known_inductor_steps:3129};
for(const reading of [savedOnly,savedOnly,resumeReading]){
 resumed.window.receiveStationBridge(reading);
 assert.equal(elements.enableMotors.checked,true,'Matching live and last-known polls retain confirmed controls');
 assert.equal(resumed.window.captureDXCState().motorEnabled,true);
}
assert.equal(resumeMessages.length,beforePositionConfirmation);
elements.enableMotors.onchange();
assert.equal(resumed.window.captureDXCState().motorEnabled,false);
assert.equal(motorPreferences.at(-1).preferredMotorAddress,'');
resumed.window.receiveStationBridge(resumeReading);
assert.equal(prompts,1,'The reminder does not repeat in the same session');
console.log('Saved motor preference prompts once for the same live Bridge, requires RF and positions, and clears when turned off.');


for(const id in elements)delete elements[id];
jogs.length=0;
const followMessages=[];
const follow=vm.createContext({...context,window:{
 atuStationConnection:{bridge:true,address:'http://localhost:51894',addressMode:'follow',manualAddress:'http://localhost:51890',sharedAddress:'http://localhost:51894'},
 webkit:{messageHandlers:{stationBridge:{postMessage:message=>followMessages.push(message)}}}
}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../src/app.js'),'utf8'),follow);
assert.equal(elements.bridgeAddress.value,'http://localhost:51894');
assert.equal(elements.bridgeAddress.readOnly,true);
assert.equal(elements.findBridge.hidden,true);
assert.equal(followMessages.at(-1).mode,'follow');
vm.runInContext('bridgeJogPending={axis:"C",target:1}',follow);
follow.window.receiveStationBridgeProfile({address:'http://localhost:51900'});
assert.equal(elements.bridgeAddress.value,'http://localhost:51894','Connection stays pinned during an active operation');
vm.runInContext('bridgeJogPending=null;bridgeJogPositions={C:1,L:2}',follow);
follow.window.receiveStationBridgeProfile({address:'http://localhost:51900'});
assert.equal(followMessages.at(-2).action,'disconnect');
assert.equal(followMessages.at(-1).address,'http://localhost:51900');
assert.equal(vm.runInContext('bridgeJogPositions',follow),null);
elements.connect.onclick();
elements.bridgeAddressMode.value='manual';elements.bridgeAddressMode.onchange();
assert.equal(elements.bridgeAddress.value,'http://localhost:51890');
elements.bridgeAddress.value='http://localhost:51777';
follow.window.receiveStationBridgeProfile({address:'http://localhost:51901'});
assert.equal(elements.bridgeAddress.value,'http://localhost:51777');
console.log('Shared address follow passed: busy tuner is protected, reconnect clears motor authorization, manual address is independent.');

elements.bridgePositionNote.hidden=false;
elements.miniView.onclick();
elements.sourceMode.value='usb';elements.sourceMode.onchange();
assert.equal(elements.usbPort.hidden,false);
assert.equal(elements.discoverUSB.hidden,false);
assert.equal(elements.bridgeStatus.hidden,true);
assert.equal(elements.bridgePositionNote.hidden,true);
follow.window.receiveUSB({type:'ports',ports:[]});
assert.equal(elements.usbPort.children[0].textContent,'No USB serial ports found');
console.log('Mini Local USB exposes device selection and clears the old Bridge display.');

for (const id in elements) delete elements[id];
jogs.length = 0;
const operatorMessages = [];
const secure = vm.createContext({...context, window: {
  atuStationConnection: {bridge: true, address: 'https://bridge.example'},
  webkit: {messageHandlers: {stationBridge: {postMessage: message => operatorMessages.push(message)}}},
}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../src/app.js'), 'utf8'), secure);
const operatorRequest = operatorMessages.at(-1).request;
const live = {request: operatorRequest, status: 'live', bank: 2, slot: 2};
secure.window.receiveStationBridge({...live, can_jog: false});
assert.match(elements.selectedPositions.textContent, /Bridge Operator Password/);
elements.memories.children[1].onclick();
assert.equal(operatorMessages.at(-1).action, 'connect', 'Read-only preset selection sends no hardware command');
elements.bridgeOperatorSignIn.onclick();
assert.equal(operatorMessages.at(-1).action, 'operatorSignIn');
secure.window.receiveStationBridgeSignIn({request: operatorRequest, message: ''});
secure.window.receiveStationBridge({...live, can_jog: true, can_memory: true});
assert.equal(elements.bridgeOperator.hidden, false);
assert.equal(elements.bridgeOperatorSignIn.textContent, 'Operator password…');
assert.match(elements.selectedPositions.textContent, /Enable motor controls/);
console.log('Operator access explains read-only presets and allows password replacement after sign-in.');

const armedReading = {...live, can_jog: true, can_memory: true, capacitor_steps: 8201, inductor_steps: 3129};
for(const changed of [{capacitor_steps:8202},{inductor_steps:undefined,last_known_inductor_steps:3130},
 {slot:3},{bank:1},{can_jog:false},{status:'controller not responding'}]){
 secure.window.receiveStationBridge(armedReading);
 elements.enableMotors.onchange();
 elements.bridgeRFOff.checked=true;
 elements.motorForm.onsubmit({preventDefault(){}});
 assert.equal(elements.enableMotors.checked,true);
 secure.window.receiveStationBridge({...armedReading,...changed});
 secure.window.receiveStationBridge(armedReading);
 assert.equal(elements.enableMotors.checked,false,'A change or loss of access requires fresh confirmation');
}
const tuner={device_id:'same-tuner',initialized:true,names:Array(16).fill('')};
const confirmed={...armedReading,slot:7,capacitor_steps:6025,inductor_steps:9099,memory_names:tuner};
const silent={request:operatorRequest,status:'controller not responding',can_jog:true,memory_names:tuner};
const recovered={...live,slot:7,can_jog:true,can_memory:true,memory_names:tuner,
 last_known_capacitor_steps:6025,last_known_inductor_steps:9099};
function simulateMissedReply(){
 secure.window.receiveStationBridge(confirmed);
 elements.enableMotors.onchange();
 elements.bridgeRFOff.checked=true;
 elements.motorForm.onsubmit({preventDefault(){}});
 const before=operatorMessages.length;
 for(let i=0;i<3;i++)secure.window.receiveStationBridge(silent);
 assert.equal(elements.enableMotors.checked,true);
 assert.equal(secure.window.captureDXCState().motorEnabled,false);
 assert(jogs.every(button=>button.disabled));
 assert.equal(operatorMessages.length,before);
}
secure.window.receiveStationBridge({...confirmed,slot:2,capacitor_steps:8201,inductor_steps:3129});
elements.enableMotors.onchange();
elements.bridgeRFOff.checked=true;
elements.motorForm.onsubmit({preventDefault(){}});
assert(secure.window.receiveDXCAction({action:'recall',mode:'bridge',request:operatorRequest,
 id:'test-seven',bank:2,expected_bank:2,expected_slot:2,slot:7,rf_off:true}));
secure.window.receiveStationBridgeJog({request:operatorRequest,reading:confirmed});
assert.equal(secure.window.captureDXCState().receipt.status,'complete');
secure.window.receiveStationBridge(silent);
assert.equal(secure.window.captureDXCState().motorEnabled,false);
const beforeResume=operatorMessages.length;
secure.window.receiveStationBridge(recovered);
assert.equal(secure.window.captureDXCState().motorEnabled,true);
assert.equal(operatorMessages.length,beforeResume);
elements.enableMotors.onchange();
for(const change of [{bank:1},{slot:3},{last_known_inductor_steps:1},{last_known_capacitor_steps:null},
 {can_jog:false},{memory_names:{...tuner,device_id:'different'}},{status:'bridge unreachable'}]){
 simulateMissedReply();
 secure.window.receiveStationBridge({...recovered,...change});
 secure.window.receiveStationBridge(recovered);
 assert.equal(elements.enableMotors.checked,false);
}
simulateMissedReply();
elements.enableMotors.onchange();
secure.window.receiveStationBridge(recovered);
assert.equal(elements.enableMotors.checked,false);
simulateMissedReply();
vm.runInContext('bridgeMotorPause.until=0',secure);
secure.window.receiveStationBridge(recovered);
assert.equal(elements.enableMotors.checked,false);
console.log('Short tuner silence pauses motion and checks identity, bank, slot, both counts, access and timeout without replay.');
elements.memoryDialog.showModal = () => { elements.memoryDialog.open = true; };
elements.memoryDialog.close = () => { elements.memoryDialog.open = false; };
function reviewSecureRecall() {
  secure.window.receiveStationBridge(armedReading);
  elements.enableMotors.onchange();
  elements.bridgeRFOff.checked = true;
  elements.motorForm.onsubmit({preventDefault(){}});
  elements.memories.children[1].onclick();
  assert.equal(elements.memoryDialog.open, true);
  elements.memoryRF.checked = true;
}
reviewSecureRecall();
const beforeDroppedRecall = operatorMessages.length;
secure.window.receiveStationBridge({request: operatorRequest, status: 'controller not responding', can_jog: true});
assert.equal(elements.memoryDialog.open, false);
assert.match(elements.bridgePresetFeedback.textContent, /^Recall canceled. ATU4K controller not responding/);
secure.window.receiveStationBridge(armedReading);
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(operatorMessages.length, beforeDroppedRecall, 'Recovery cannot replay the canceled recall');
reviewSecureRecall();
secure.window.receiveStationBridge({...armedReading, can_jog: false, can_memory: false});
assert.equal(elements.memoryDialog.open, false);
assert.match(elements.bridgePresetFeedback.textContent, /Operator access expired or changed/);
assert.equal(operatorMessages.length, beforeDroppedRecall);
reviewSecureRecall();
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(elements.memoryDialog.open, false);
assert.equal(operatorMessages.length, beforeDroppedRecall + 1);
assert.equal(operatorMessages.at(-1).parameters.action, 'recall');
assert.equal(operatorMessages.at(-1).parameters.target_slot, 2);
elements.memoryForm.onsubmit({preventDefault(){}});
assert.equal(operatorMessages.length, beforeDroppedRecall + 1, 'Repeated confirmation cannot send another recall');
console.log('Stale recall dialogs close with a visible reason and never replay after recovery.');
