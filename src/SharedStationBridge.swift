import Foundation

enum SharedStationBridge {
    private struct Profile: Decodable {
        let schema: Int
        let address: String
    }

    static func read(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> String? {
        let file = home.appendingPathComponent("Library/Application Support/DX Caliber Station/bridge.json")
        guard let handle = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount: 4096),
              let profile = try? JSONDecoder().decode(Profile.self, from: data),
              profile.schema == 1, let url = components(profile.address),
              url.path.isEmpty || url.path == "/" else { return nil }
        return profile.address
    }

    static func sameEndpoint(_ lhs: String, _ rhs: String) -> Bool {
        guard let first = components(lhs), let second = components(rhs) else { return false }
        func endpoint(_ url: URLComponents) -> String {
            let host = url.host?.lowercased() ?? ""
            let local = ["localhost", "127.0.0.1", "[::1]", "::1"].contains(host)
            let scheme = url.scheme?.lowercased() ?? ""
            return "\(scheme)://\(local ? "loopback" : host):\(url.port ?? (scheme == "https" ? 443 : 80))"
        }
        return endpoint(first) == endpoint(second)
    }

    private static func components(_ address: String) -> URLComponents? {
        guard let url = URLComponents(string: address), let host = url.host, !host.isEmpty,
              let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.port.map({ (1...65535).contains($0) }) ?? true else { return nil }
        return url
    }
}
