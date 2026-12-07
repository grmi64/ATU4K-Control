import Foundation
import dnssd

/// A short Bonjour scan for the same service used by DX Caliber.
final class StationBridgeDiscovery {
    private struct Service: Hashable {
        let interface: UInt32
        let name: String
        let type: String
        let domain: String
    }

    struct Bridge: Hashable {
        let name: String
        let address: String
        let local: Bool
    }

    private var browser: DNSServiceRef?
    private var resolvers: [Service: DNSServiceRef] = [:]
    private var bridges: [Service: Bridge] = [:]
    private var timeout: DispatchWorkItem?
    private var error: DNSServiceErrorType = 0

    func start(completion: @escaping ([Bridge], DNSServiceErrorType) -> Void) {
        stop()
        let context = Unmanaged.passUnretained(self).toOpaque()
        let code = DNSServiceBrowse(&browser, 0, 0, "_dxcsb._tcp", "local.", {
            _, flags, index, error, name, type, domain, context in
            guard let context else { return }
            let discovery = Unmanaged<StationBridgeDiscovery>.fromOpaque(context).takeUnretainedValue()
            guard error == 0 else { discovery.error = error; return }
            guard let name, let type, let domain else { return }
            let service = Service(interface: index, name: String(cString: name),
                                  type: String(cString: type), domain: String(cString: domain))
            discovery.browse(service, added: flags & UInt32(kDNSServiceFlagsAdd) != 0)
        }, context)
        guard code == 0, let browser else { completion([], code); return }
        let queueCode = DNSServiceSetDispatchQueue(browser, .main)
        guard queueCode == 0 else { stop(); completion([], queueCode); return }

        let timeout = DispatchWorkItem { [weak self] in
            guard let self else { return }
            let results = Set(self.bridges.values).sorted {
                if $0.local != $1.local { return $0.local }
                return ($0.name.lowercased(), $0.address) < ($1.name.lowercased(), $1.address)
            }
            let error = self.error
            self.stop()
            completion(results, error)
        }
        self.timeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: timeout)
    }

    func stop() {
        timeout?.cancel()
        timeout = nil
        if let browser { DNSServiceRefDeallocate(browser) }
        browser = nil
        for ref in resolvers.values { DNSServiceRefDeallocate(ref) }
        resolvers.removeAll()
        bridges.removeAll()
        error = 0
    }

    private func browse(_ service: Service, added: Bool) {
        guard added else {
            if let ref = resolvers.removeValue(forKey: service) { DNSServiceRefDeallocate(ref) }
            bridges.removeValue(forKey: service)
            return
        }
        guard resolvers[service] == nil, resolvers.count < 32 else { return }
        var ref: DNSServiceRef?
        let context = Unmanaged.passUnretained(self).toOpaque()
        let code = DNSServiceResolve(&ref, 0, service.interface, service.name, service.type, service.domain, {
            ref, _, _, error, _, host, port, length, bytes, context in
            guard error == 0, let ref, let host, let context else { return }
            let discovery = Unmanaged<StationBridgeDiscovery>.fromOpaque(context).takeUnretainedValue()
            guard length <= 1024 else { return }
            let txt = bytes.map { Data(bytes: $0, count: Int(length)) } ?? Data()
            discovery.resolved(ref, host: String(cString: host), port: UInt16(bigEndian: port), txt: txt)
        }, context)
        guard code == 0, let ref else { return }
        guard DNSServiceSetDispatchQueue(ref, .main) == 0 else { DNSServiceRefDeallocate(ref); return }
        resolvers[service] = ref
    }

    private func resolved(_ ref: DNSServiceRef, host: String, port: UInt16, txt: Data) {
        guard port != 0, let service = resolvers.first(where: { $0.value == ref })?.key else { return }
        let local = service.interface == kDNSServiceInterfaceIndexLocalOnly
        let hostname = host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
        let address: String
        let record = NetService.dictionary(fromTXTRecord: txt)
        if let scheme = record["scheme"] {
            guard !local, scheme == Data("https".utf8),
                  let ipData = record["ip"], let ip = String(data: ipData, encoding: .utf8),
                  Self.isPrivateIPv4(ip) else { return }
            address = "https://\(ip):\(port)"
        } else if local && hostname == "localhost" {
            address = "http://127.0.0.1:\(port)"
        } else {
            let pattern = #"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+local$"#
            guard hostname.range(of: pattern, options: .regularExpression) != nil else { return }
            address = "http://\(hostname):\(port)"
        }
        bridges[service] = Bridge(name: service.name, address: address, local: local)
    }

    private static func isPrivateIPv4(_ ip: String) -> Bool {
        let parts = ip.split(separator: ".", omittingEmptySubsequences: false)
        let bytes = parts.compactMap { part -> UInt8? in
            guard let byte = UInt8(part), String(byte) == String(part) else { return nil }
            return byte
        }
        guard parts.count == 4, bytes.count == 4 else { return false }
        return bytes[0] == 10 || (bytes[0] == 172 && (16...31).contains(bytes[1])) ||
            (bytes[0] == 192 && bytes[1] == 168)
    }

    deinit { stop() }
}
