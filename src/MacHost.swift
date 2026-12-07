import Cocoa
import WebKit
final class AppDelegate:NSObject,NSApplicationDelegate,WKNavigationDelegate,WKScriptMessageHandler {
 var usbActive=false
 var currentView="full"
 var window:NSWindow!
 var web:WKWebView!
 let usb=USBStatus()
 let dxc=DXCBridge()
 let stationBridge=StationBridgeStatus()
 let bridgeDiscovery=StationBridgeDiscovery()
 var bridgeSelected=false
 private let bridgePositionKey="positions.stationBridge.lastKnown.v1"
 private let bridgeNamesKey="connection.stationBridge.memoryNames.v1"
 private let recallRFOffKey="memory.recallRFOff"
 private let bridgeAddressKey = "connection.stationBridgeAddress"
 private let manualBridgeAddressKey = "connection.stationBridgeManualAddress"
 private let sharedBridgeAddressKey = "connection.stationBridgeLastSharedAddress"
 private let bridgeAddressModeKey = "connection.stationBridgeAddressMode"
 private let bridgeMotorAddressKey="connection.bridgeMotorPreferenceAddress"
 func applicationDidFinishLaunching(_ notification:Notification){
  let config=WKWebViewConfiguration();config.websiteDataStore = .nonPersistent();config.userContentController.add(self,name:"presentation");config.userContentController.add(self,name:"labels");config.userContentController.add(self,name:"usb");config.userContentController.add(self,name:"dxcState")
  config.userContentController.add(self,name:"stationBridge")
  let defaults=UserDefaults.standard
  bridgeSelected=defaults.bool(forKey:"connection.stationBridge")
  let legacyAddress = defaults.string(forKey: bridgeAddressKey) ?? ""
  let manualAddress = defaults.string(forKey: manualBridgeAddressKey) ?? legacyAddress
  let sharedAddress = sharedBridgeAddress()
  let defaultFollow = !sharedAddress.isEmpty &&
   (legacyAddress.isEmpty || SharedStationBridge.sameEndpoint(legacyAddress, sharedAddress))
  let addressMode = defaults.string(forKey: bridgeAddressModeKey) ?? (defaultFollow ? "follow" : "manual")
  let stationConnection:[String:Any] = [
   "bridge":bridgeSelected, "address":addressMode == "follow" ? sharedAddress : manualAddress,
   "addressMode":addressMode, "manualAddress":manualAddress, "sharedAddress":sharedAddress,
   "lastKnown": defaults.dictionary(forKey:bridgePositionKey) ?? [:],
   "lastNames": defaults.dictionary(forKey:bridgeNamesKey) ?? [:],
   "preferredMotorAddress": defaults.string(forKey:bridgeMotorAddressKey) ?? ""
  ]
  if let data=try? JSONSerialization.data(withJSONObject:stationConnection){config.userContentController.addUserScript(WKUserScript(source:"window.atuStationConnection="+String(decoding:data,as:UTF8.self)+";",injectionTime:.atDocumentStart,forMainFrameOnly:true))}
  let savedView=defaults.string(forKey:"presentation.view") ?? "full"
  currentView=["full","compact","mini"].contains(savedView) ? savedView:"full"
  let presentation:[String:Any] = ["view":currentView,"light":defaults.bool(forKey:"presentation.light"),"recallRFOff":defaults.bool(forKey:recallRFOffKey)]
  if let data=try? JSONSerialization.data(withJSONObject:presentation),let json=String(data:data,encoding:.utf8){config.userContentController.addUserScript(WKUserScript(source:"window.atuPresentation="+json+";",injectionTime:.atDocumentStart,forMainFrameOnly:true))}
  if let cache=UserDefaults.standard.dictionary(forKey:"positions.lastKnown.v1"),let data=try? JSONSerialization.data(withJSONObject:cache),let json=String(data:data,encoding:.utf8){config.userContentController.addUserScript(WKUserScript(source:"window.atuLastPositions="+json+";",injectionTime:.atDocumentStart,forMainFrameOnly:true))}
  let names=UserDefaults.standard.stringArray(forKey:"memoryLabels.v1") ?? []
  if let data=try? JSONSerialization.data(withJSONObject:names),let json=String(data:data,encoding:.utf8){config.userContentController.addUserScript(WKUserScript(source:"window.atuSavedLabels="+json+";",injectionTime:.atDocumentStart,forMainFrameOnly:true))}
  web=WKWebView(frame:.zero,configuration:config);web.navigationDelegate=self
  window=NSWindow(contentRect:NSRect(x:0,y:0,width:1020,height:900),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
  // Keep the window alive through applicationWillTerminate so its frame can be saved.
  window.isReleasedWhenClosed = false
  window.title="ATU4K Control";window.minSize=NSSize(width:670,height:550);window.contentView=web;window.center();window.minSize=currentView=="mini" ? NSSize(width:360,height:530):NSSize(width:670,height:550)
  window.setContentSize(viewSize(currentView))
  _ = window.setFrameUsingName("ATU4K."+currentView)
  window.makeKeyAndOrderFront(nil)
  let menu=NSMenu();let item=NSMenuItem();menu.addItem(item);let appMenu=NSMenu();appMenu.addItem(withTitle:"Quit ATU4K Control",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q");item.submenu=appMenu
  let settingsItem=NSMenuItem();menu.addItem(settingsItem);let settingsMenu=NSMenu(title:"Settings");settingsItem.submenu=settingsMenu
  settingsMenu.addItem(withTitle:"Export settings backup…",action:#selector(exportSettings),keyEquivalent:"")
  settingsMenu.addItem(withTitle:"Import settings backup…",action:#selector(importSettings),keyEquivalent:"")
  settingsMenu.addItem(.separator())
  settingsMenu.addItem(withTitle:"Enter Demo Mode",action:#selector(enterDemo),keyEquivalent:"")
  settingsMenu.addItem(withTitle:"Exit Demo Mode",action:#selector(exitDemo),keyEquivalent:"")
  let shareItem=NSMenuItem(title:"Share with DX Caliber",action:#selector(toggleDXCSharing(_:)),keyEquivalent:"");shareItem.state=UserDefaults.standard.object(forKey:"dxc.sharing") as? Bool == false ? .off:.on;dxc.sharing=shareItem.state == .on;settingsMenu.addItem(shareItem)
  dxc.refresh={[weak self] done in guard let self=self else{done();return};self.web.evaluateJavaScript("window.captureDXCState && window.captureDXCState()"){[weak self] result,error in if error==nil,let state=result as? [String:Any]{self?.dxc.publish(state)};done()}}
  dxc.perform={[weak self] value,done in guard let self=self,let data=try? JSONSerialization.data(withJSONObject:value),let json=String(data:data,encoding:.utf8) else{done(false);return};self.web.evaluateJavaScript("window.receiveDXCAction && window.receiveDXCAction("+json+")"){result,error in done(error==nil && result as? Bool==true)}};dxc.start()
  NSApp.mainMenu=menu
  if let url=Bundle.main.url(forResource:"index",withExtension:"html"){web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())}
  usb.event={[weak self] payload in DispatchQueue.main.async{self?.sendUSB(payload)}}
  NSApp.activate(ignoringOtherApps:true)
 }
 private func sharedBridgeAddress() -> String {
  let defaults = UserDefaults.standard
  if let address = SharedStationBridge.read() {
   if defaults.string(forKey:sharedBridgeAddressKey) != address {
    defaults.set(address, forKey:sharedBridgeAddressKey)
   }
   return address
  }
  return defaults.string(forKey:sharedBridgeAddressKey) ?? ""
 }
 func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){
  guard message.frameInfo.isMainFrame,message.frameInfo.request.url?.isFileURL == true else{return}
  if message.name=="dxcState" {if let value=message.body as? [String:Any]{dxc.publish(value)};return}
  if message.name=="stationBridge" {
   guard let command=message.body as? [String:Any],let action=command["action"] as? String else{return}
   switch action {
   case "source":
    bridgeSelected=command["bridge"] as? Bool == true
    if command["remember"] as? Bool == true {UserDefaults.standard.set(bridgeSelected,forKey:"connection.stationBridge")}
    stationBridge.stop()
    bridgeDiscovery.stop()
   case "operatorSignIn":
    if let request = command["request"] as? Int { promptForBridgeOperator(request: request) }
   case "profile":
    sendStationBridge(["address":sharedBridgeAddress()],to:"receiveStationBridgeProfile")
   case "addressMode":
    guard let mode=command["mode"] as? String, ["follow","manual"].contains(mode) else{return}
    UserDefaults.standard.set(mode, forKey:bridgeAddressModeKey)
   case "find":
    guard bridgeSelected,let request=command["request"] as? Int else{return}
    bridgeDiscovery.start{[weak self] bridges,error in
     let results=bridges.map{["name":$0.name,"address":$0.address,"local":$0.local] as [String:Any]}
     self?.sendStationBridge(["request":request,"bridges":results,"error":error],to:"receiveStationBridgeDiscovery")
    }
   case "connect":
    guard bridgeSelected,!usbActive,let enteredAddress=command["address"] as? String,let request=command["request"] as? Int else{return}
    let address=enteredAddress.trimmingCharacters(in:.whitespacesAndNewlines)
    bridgeDiscovery.stop()
    guard let url=StationBridgeStatus.statusURL(for:address) else{sendStationBridge(["status":"bridge invalid address","request":request]);return}
    let defaults = UserDefaults.standard
    let mode = command["mode"] as? String == "follow" ? "follow" : "manual"
    defaults.set(mode, forKey:bridgeAddressModeKey)
    if mode == "manual" { defaults.set(address, forKey:manualBridgeAddressKey) }
    if let previous = defaults.string(forKey:bridgeAddressKey), previous != address {
     defaults.removeObject(forKey:bridgeMotorAddressKey)
    }
    defaults.set(address, forKey:bridgeAddressKey)
    stationBridge.start(url:url){[weak self] payload in
     guard let self else{return}
     var response=payload;response["request"]=request
     response["lastKnown"]=self.rememberBridgePositions(payload,address:address)
     response["lastNames"]=self.rememberBridgeNames(payload,address:address)
     self.sendStationBridge(response)
    }
   case "disconnect": stationBridge.stop()
   case "nameMemory":
    guard bridgeSelected,let request=command["request"] as? Int,let parameters=command["parameters"] as? [String:Any] else{return}
    stationBridge.jog(parameters,nameEdit:true){[weak self] payload in
     guard let self else{return}
     var response=payload;response["request"]=request
     if let address=UserDefaults.standard.string(forKey:"connection.stationBridgeAddress") {
      response["lastNames"]=self.rememberBridgeNames(payload,address:address)
     }
     self.sendStationBridge(response,to:"receiveStationBridgeNames")
    }
   case "jog":
    guard bridgeSelected,!usbActive,let request=command["request"] as? Int,let parameters=command["parameters"] as? [String:Any] else{return}
    stationBridge.jog(parameters){[weak self] payload in
     var response=payload;response["request"]=request
     self?.sendStationBridge(response,to:"receiveStationBridgeJog")
    }
   default: break
   }
   return
  }
  if message.name=="usb" {
   guard let command=message.body as? [String:Any],let action=command["action"] as? String else{return}
   if action=="ports" || action=="discover"{let devices=USBDiscovery.devices();sendUSB(["type":"ports","ports":devices.compactMap{$0["path"] as? String},"devices":devices,"discovery":action=="discover"]);return}
   guard let request=command["request"] as? Int,request>=0 else{return}
   if bridgeSelected && action != "disconnect" {return}
   if action=="enableMemory",let enabled=command["enabled"] as? Bool,let rfOff=command["rfOff"] as? Bool{usb.enableMemory(enabled,rfOff:rfOff,request:request);return}
   if action=="selectBank",let bank=command["bank"] as? Int,let id=command["id"] as? Int{usb.selectBank(bank,id:id,request:request);return}
   if action=="recall",let bank=command["bank"] as? Int,let slot=command["slot"] as? Int,let id=command["id"] as? Int,let rfOff=command["rfOff"] as? Bool{usb.recall(bank:bank,slot:slot,id:id,rfOff:rfOff,request:request);return}
   if action=="saveMemory",let bank=command["bank"] as? Int,let slot=command["slot"] as? Int,let id=command["id"] as? Int,let rfOff=command["rfOff"] as? Bool{usb.saveMemory(bank:bank,slot:slot,id:id,rfOff:rfOff,request:request);return}
   if action=="enableMotors",let C=command["C"] as? Int,let L=command["L"] as? Int,let rfOff=command["rfOff"] as? Bool{usb.enableMotors(C:C,L:L,rfOff:rfOff,request:request);return}
   if action=="disableMotors"{usb.disableMotors(request:request);return}
   if action=="jog",let axis=command["axis"] as? String,let delta=command["delta"] as? Int,let id=command["id"] as? Int{usb.jog(axis:axis,delta:delta,id:id,request:request);return}
   if action=="connect",let path=command["path"] as? String{usbActive=true;usb.connect(path:path,request:request)}
   else if action=="disconnect"{usbActive=false;usb.disconnect(request:request)}
   return
  }
  if message.name=="labels" {if let names=message.body as? [String],names.count==16,names.allSatisfy({$0.count<=40}){UserDefaults.standard.set(names,forKey:"memoryLabels.v1")};return}
  if message.name=="presentation",let settings=message.body as? [String:String],let address=settings["preferredMotorAddress"]{
   let defaults=UserDefaults.standard
   if address.isEmpty{defaults.removeObject(forKey:bridgeMotorAddressKey)}
   else if address==defaults.string(forKey:"connection.stationBridgeAddress"){defaults.set(address,forKey:bridgeMotorAddressKey)}
   return
  }
  if let settings=message.body as? [String:Bool],let recallRFOff=settings["recallRFOff"]{UserDefaults.standard.set(recallRFOff,forKey:recallRFOffKey);return}
  if let theme=message.body as? [String:Bool],let light=theme["light"]{UserDefaults.standard.set(light,forKey:"presentation.light");return}
  guard let mode=message.body as? String,["compact","full","mini"].contains(mode) else{return}
  UserDefaults.standard.set(mode,forKey:"presentation.view")
  guard mode != currentView else{return}
  window.saveFrame(usingName:"ATU4K."+currentView);currentView=mode
  window.minSize=mode=="mini" ? NSSize(width:360,height:530) : NSSize(width:670,height:550)
  let top=window.frame.maxY;window.setContentSize(viewSize(mode));var frame=window.frame;frame.origin.y=top-frame.height;window.setFrame(frame,display:true)
  _ = window.setFrameUsingName("ATU4K."+mode)

 }
 private func promptForBridgeOperator(request: Int) {
  func report(_ message: String) {
   sendStationBridge(["request": request, "message": message], to: "receiveStationBridgeSignIn")
  }
  guard bridgeSelected, let origin = stationBridge.operatorOrigin else {
   report("Connect to a private HTTPS Station Bridge to sign in.")
   return
  }
  let keychain = BridgeOperatorKeychain(origin: origin)
  let saved: String?
  let keychainUnavailable: Bool
  do {
   saved = try keychain.load()
   keychainUnavailable = false
  } catch {
   saved = nil
   keychainUnavailable = true
  }

  let explanation = NSTextField(wrappingLabelWithString: "Use your Bridge Operator Password to recall presets and control the tuner. Use your Raspberry Pi login in Station Bridge Setup to install or update the Bridge.")
  let label = NSTextField(labelWithString: "Bridge Operator Password")
  label.font = .systemFont(ofSize: NSFont.systemFontSize, weight: .semibold)
  let password = NSSecureTextField()
  password.setAccessibilityLabel("Bridge Operator Password")
  password.placeholderString = saved == nil ? "Enter operator password" : "Use saved password"
  let remember = NSButton(checkboxWithTitle: "Remember password in Keychain", target: nil, action: nil)
  remember.state = saved == nil ? .off : .on
  let hint = NSTextField(wrappingLabelWithString: keychainUnavailable
   ? "Keychain is unavailable. You can still enter your password."
   : saved == nil ? "Saved passwords are specific to this Bridge address."
   : "Leave blank to use the saved password, or type the current password to replace it. Uncheck to remove it after sign-in.")
  hint.textColor = .secondaryLabelColor
  hint.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
  let endpoint = NSTextField(wrappingLabelWithString: origin)
  endpoint.font = hint.font
  endpoint.textColor = .secondaryLabelColor
  let help = NSButton(title: "Forgot your Bridge Operator Password?", target: self,
                      action: #selector(showBridgePasswordRecovery))
  help.bezelStyle = .inline

  let cancel = NSButton(title: "Cancel", target: self, action: #selector(cancelBridgeOperatorSignIn))
  cancel.keyEquivalent = "\u{1b}"
  let submit = NSButton(title: "Sign in", target: self, action: #selector(submitBridgeOperatorSignIn))
  submit.keyEquivalent = "\r"
  let buttons = NSStackView(views: [NSView(), cancel, submit])
  buttons.orientation = .horizontal
  buttons.spacing = 8

  let fields = NSStackView(views: [explanation, endpoint, label, password, remember, hint, help, buttons])
  fields.orientation = .vertical
  fields.alignment = .leading
  fields.spacing = 8
  fields.setCustomSpacing(14, after: endpoint)
  fields.setCustomSpacing(15, after: help)
  let contentWidth: CGFloat = 396
  let padding: CGFloat = 22
  for text in [explanation, endpoint, hint] {
   text.preferredMaxLayoutWidth = contentWidth
   text.widthAnchor.constraint(equalToConstant: contentWidth).isActive = true
  }
  endpoint.lineBreakMode = .byCharWrapping
  password.widthAnchor.constraint(equalToConstant: contentWidth).isActive = true
  buttons.widthAnchor.constraint(equalToConstant: contentWidth).isActive = true
  let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: contentWidth + padding * 2,
                                         height: ceil(fields.fittingSize.height) + padding * 2),
                      styleMask: [.titled], backing: .buffered, defer: false)
  panel.title = "Station Bridge operator sign-in"
  if let content = panel.contentView {
   fields.translatesAutoresizingMaskIntoConstraints = false
   content.addSubview(fields)
   NSLayoutConstraint.activate([
    fields.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: padding),
    fields.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -padding),
    fields.topAnchor.constraint(equalTo: content.topAnchor, constant: padding),
   ])
  }
  panel.defaultButtonCell = submit.cell as? NSButtonCell
  panel.initialFirstResponder = password
  panel.center()
  let result = NSApp.runModal(for: panel)
  panel.orderOut(nil)
  guard result == .OK else {
   report("")
   return
  }
  let entered = password.stringValue
  password.stringValue = ""
  let usedSavedPassword = entered.isEmpty && saved != nil
  let credential = entered.isEmpty ? saved ?? "" : entered
  let shouldRemember = remember.state == .on
  guard stationBridge.operatorOrigin == origin else {
   report("The Station Bridge address changed. Open operator sign-in again.")
   return
  }
  stationBridge.signIn(password: credential) { error in
   if let error {
    report(usedSavedPassword ? error + " Open operator sign-in and enter your current password to retry." : error)
    return
   }
   var message = "Signed in. Verify the positions and confirm RF is off before enabling controls."
   do {
    if shouldRemember {
     if !usedSavedPassword { try keychain.save(credential) }
    } else if saved != nil || keychainUnavailable {
     try keychain.forget()
    }
   } catch {
    message = shouldRemember ? "Signed in. Keychain could not save your password."
                             : "Signed in. Keychain could not remove the saved password."
   }
   report(message)
  }
 }

 @objc private func cancelBridgeOperatorSignIn() { NSApp.stopModal(withCode: .cancel) }
 @objc private func submitBridgeOperatorSignIn() {
  NSApp.modalWindow?.makeFirstResponder(nil)
  NSApp.stopModal(withCode: .OK)
 }

 @objc private func showBridgePasswordRecovery() {
  let help = NSAlert()
  help.messageText = "Recover access to Station Bridge"
  help.informativeText = "Check the password manager you used during setup. If ATU4K Control saved the password in Keychain, return to sign-in and leave the field blank to use it."
  let back = help.addButton(withTitle: "Back to sign-in")
  let scroll = NSScrollView(frame: CGRect(x: 0, y: 0, width: 410, height: 250))
  scroll.hasVerticalScroller = true
  scroll.borderType = .bezelBorder
  let body = NSTextView(frame: CGRect(origin: .zero, size: scroll.contentSize))
  body.isEditable = false
  body.isSelectable = true
  body.isVerticallyResizable = true
  body.autoresizingMask = .width
  body.textContainer?.widthTracksTextView = true
  body.textContainerInset = NSSize(width: 9, height: 9)
  body.font = .systemFont(ofSize: NSFont.systemFontSize)
  body.string = """
  If you can’t find the password, the Pi administrator can reset it. Station Bridge stores a verifier, so the original password can’t be recovered from the Pi.

  1. Sign in to the Pi over SSH using its Pi username and login password.
  2. Generate a verifier on the Pi. At the hidden prompt, enter a new password of 16–128 characters without spaces and save it to your password manager.

  systemd-ask-password 'New Bridge Operator Password:' | /usr/local/bin/dxcsb hash-operator-password

  3. Run sudoedit /etc/dxcsb/dxcsb.env. Replace the value on the DXCSB_OPERATOR_VERIFIER line with the full verifier printed above, then save the file.
  4. When the station is idle, run sudo systemctl restart dxcsb. This ends existing operator sessions. Sign in with the new password and select Remember password in Keychain to replace the saved copy on this Mac.
  """
  scroll.documentView = body
  help.accessoryView = scroll
  help.layout()
  help.window.initialFirstResponder = back
  body.scrollRangeToVisible(NSRange(location: 0, length: 0))
  help.runModal()
 }
 @objc func toggleDXCSharing(_ item:NSMenuItem){dxc.sharing = !dxc.sharing;item.state=dxc.sharing ? .on:.off;UserDefaults.standard.set(dxc.sharing,forKey:"dxc.sharing")}
 @objc func enterDemo(){guard !usbActive else{let alert=NSAlert();alert.messageText="Disconnect USB before entering Demo Mode";alert.runModal();return};web.evaluateJavaScript("window.setDemoMode(true)",completionHandler:nil)}
 @objc func exitDemo(){web.evaluateJavaScript("window.setDemoMode(false)",completionHandler:nil)}
 func settingsError(_ error:Error){let alert=NSAlert();alert.messageText="Settings backup unavailable";alert.informativeText=error.localizedDescription;alert.runModal()}
 @objc func exportSettings(){
  let panel=NSSavePanel();panel.nameFieldStringValue="ATU4K-settings.json";guard panel.runModal() == .OK,let url=panel.url else{return}
  let settings=SettingsBackup(labels:UserDefaults.standard.stringArray(forKey:"memoryLabels.v1") ?? Array(repeating:"",count:16),view:currentView,light:UserDefaults.standard.bool(forKey:"presentation.light"))
  do{try settings.validate();let encoder=JSONEncoder();encoder.outputFormatting=[.prettyPrinted,.sortedKeys];try encoder.encode(settings).write(to:url,options:.atomic)}catch{settingsError(error)}
 }
 @objc func importSettings(){
  guard !usbActive else{let alert=NSAlert();alert.messageText="Disconnect USB before importing settings";alert.informativeText="Use Disconnect in the app, then import your backup.";alert.runModal();return}
  let panel=NSOpenPanel();panel.allowsMultipleSelection=false;panel.canChooseDirectories=false;guard panel.runModal() == .OK,let url=panel.url else{return}
  do{
   let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0;guard size<=65536 else{throw NSError(domain:"ATU4K",code:2,userInfo:[NSLocalizedDescriptionKey:"Backup file is too large."])}
   let settings=try JSONDecoder().decode(SettingsBackup.self,from:Data(contentsOf:url));try settings.validate()
   let alert=NSAlert();alert.messageText="Replace app settings?";alert.informativeText="Import 16 memory names, \(settings.view.capitalized) view and \(settings.light ? "Light":"Dark") theme. Limits: C 0–9555, L 0–9200. Hardware presets and motor positions are not included. Controls stay disabled.";alert.addButton(withTitle:"Import settings");alert.addButton(withTitle:"Cancel");guard alert.runModal() == .alertFirstButtonReturn else{return}
   UserDefaults.standard.set(settings.memoryLabels,forKey:"memoryLabels.v1")
   let data=try JSONEncoder().encode(settings);let json=String(decoding:data,as:UTF8.self)
   web.evaluateJavaScript("window.applySettingsBackup("+json+")",completionHandler:nil)
  }catch{settingsError(error)}
 }
 func viewSize(_ mode:String)->NSSize{mode=="mini" ? NSSize(width:410,height:600):(mode=="compact" ? NSSize(width:800,height:650):NSSize(width:1020,height:900))}
 func sendUSB(_ input:[String:Any]){var event=input
  if let type=event["type"] as? String,["jogComplete","recallComplete","saveComplete"].contains(type),let C=event["C"] as? Int,let L=event["L"] as? Int,(0...9555).contains(C),(0...9200).contains(L){let cache:[String:Any] = ["C":C,"L":L,"savedAt":ISO8601DateFormatter().string(from:Date())];UserDefaults.standard.set(cache,forKey:"positions.lastKnown.v1");event["lastKnown"]=cache}
if let type=event["type"] as? String,["closed","error"].contains(type){usbActive=false};guard let data=try? JSONSerialization.data(withJSONObject:event),let json=String(data:data,encoding:.utf8) else{return};web.evaluateJavaScript("window.receiveUSB && window.receiveUSB("+json+");",completionHandler:nil)}
 func sendStationBridge(_ payload:[String:Any],to handler:String="receiveStationBridge") {
  guard let data=try? JSONSerialization.data(withJSONObject:payload) else{return}
  web.evaluateJavaScript("window.\(handler) && window.\(handler)("+String(decoding:data,as:UTF8.self)+");",completionHandler:nil)
 }
 private func rememberBridgePositions(_ payload:[String:Any],address:String)->[String:Any] {
  let defaults=UserDefaults.standard
  let saved=defaults.dictionary(forKey:bridgePositionKey) ?? [:]
  guard let status=payload["status"] as? String,!status.hasPrefix("bridge ") else{return saved}
  var next:[String:Any]=["address":address]
  for key in ["capacitor_steps","inductor_steps"] {
   if let value=(payload[key] ?? payload["last_known_"+key]) as? Int {next[key]=value}
  }
  if next["capacitor_steps"] == nil && next["inductor_steps"] == nil {
   if saved["address"] as? String == address {defaults.removeObject(forKey:bridgePositionKey);return [:]}
   return saved
  }
  if !NSDictionary(dictionary:next).isEqual(to:saved) {defaults.set(next,forKey:bridgePositionKey)}
  return next
 }
 private func rememberBridgeNames(_ payload:[String:Any],address:String)->[String:Any] {
  let defaults=UserDefaults.standard
  let saved=defaults.dictionary(forKey:bridgeNamesKey) ?? [:]
  guard let names=payload["memory_names"] as? [String:Any] else{return saved}
  var next:[String:Any]=["address":address,"memory_names":names]
  if let bank=payload["bank"] as? Int {
   next["bank"]=bank
   if let slot=payload["slot"] as? Int {next["slot"]=slot}
  }else if saved["address"] as? String == address,
           let oldNames=saved["memory_names"] as? [String:Any],
           oldNames["device_id"] as? String == names["device_id"] as? String {
   next["bank"]=saved["bank"]
   next["slot"]=saved["slot"]
  }
  if !NSDictionary(dictionary:next).isEqual(to:saved) {defaults.set(next,forKey:bridgeNamesKey)}
  return next
 }
 func applicationWillTerminate(_ notification:Notification){
  window?.saveFrame(usingName:"ATU4K."+currentView)
  bridgeDiscovery.stop()
  stationBridge.stop()
  dxc.stop()
  usb.shutdown()
 }
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
 func webView(_ webView:WKWebView,decidePolicyFor navigationAction:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel)}
}
@main struct Main {static func main(){let app=NSApplication.shared;app.setActivationPolicy(.regular);let delegate=AppDelegate();app.delegate=delegate;app.run()}}
