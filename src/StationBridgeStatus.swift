import Foundation
import Security

struct BridgeOperatorKeychain {
    let origin: String

    private var query: [String: Any] {
        var endpoint = URLComponents(string: origin)
        let host = endpoint?.host?.lowercased()
        endpoint?.host = host
        if endpoint?.port == 443 { endpoint?.port = nil }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.ny6c.ladderline.StationBridgeOperator",
            kSecAttrAccount as String: endpoint?.string ?? origin,
        ]
    }

    func load() throws -> String? {
        var request = query
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data,
              let password = String(data: data, encoding: .utf8), !password.isEmpty else {
            throw KeychainError(status: status)
        }
        return password
    }

    func save(_ password: String) throws {
        let value = [kSecValueData as String: Data(password.utf8)]
        var status = SecItemUpdate(query as CFDictionary, value as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(value) { _, new in new } as CFDictionary, nil)
        }
        if status != errSecSuccess { throw KeychainError(status: status) }
    }

    func forget() throws {
        let status = SecItemDelete(query as CFDictionary)
        if status != errSecSuccess && status != errSecItemNotFound { throw KeychainError(status: status) }
    }

    private struct KeychainError: Error {
        let status: OSStatus
    }
}

/// Uses the Bridge’s ATU4K status and operator-protected controls.
final class StationBridgeStatus {
    private struct Snapshot: Decodable {
        struct MemoryNames: Decodable {
            let device_id: String
            let names: [String]
            let initialized: Bool
            var payload: [String: Any] { ["device_id": device_id, "names": names, "initialized": initialized] }
        }
        struct StepperTune: Decodable {
            let status: String
            let bank: Int?
            let slot: Int?
            let capacitor_steps: Int?
            let inductor_steps: Int?
            let last_known_capacitor_steps: Int?
            let last_known_inductor_steps: Int?
            let memory_names: MemoryNames?
        }
        let steppertune: StepperTune?
        let can_jog: Bool?
        let can_memory: Bool?
        let can_name_memory: Bool?
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.timeoutIntervalForRequest = 3
        config.timeoutIntervalForResource = 195
        return URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }()
    private var timer: Timer?
    private var task: URLSessionDataTask?
    private var pollID = UUID()
    private var jogTask: URLSessionDataTask?
    private var jogURL: URL?
    private var signInTask: URLSessionDataTask?
    private var operatorCookie: HTTPCookie?
    var operatorOrigin: String? {
        guard let url = jogURL, url.scheme == "https" else { return nil }
        return Self.origin(for: url)
    }

    private static func origin(for url: URL) -> String? {
        URL(string: "/", relativeTo: url)?.absoluteString.dropLast().description
    }
    private var generation = UUID()

    static func statusURL(for address: String) -> URL? {
        let address = address.trimmingCharacters(in: .whitespacesAndNewlines)
        guard var url = URLComponents(string: address),
              let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
              let host = url.host, !host.isEmpty, url.user == nil, url.password == nil,
              url.port.map({ (1...65535).contains($0) }) ?? true else { return nil }
        url.path = "/api/v1/status"
        url.query = nil
        url.fragment = nil
        return url.url
    }

    func start(url: URL, update: @escaping ([String: Any]) -> Void) {
        stop()
        let generation = self.generation
        if url.scheme == "https" || (url.scheme == "http" && ["127.0.0.1", "localhost", "[::1]", "::1"].contains(url.host ?? "")) {
            jogURL = url
        }
        let poll: () -> Void = { [weak self] in
            guard let self, self.generation == generation, self.task == nil, self.jogTask == nil else { return }
            let id = UUID()
            self.pollID = id
            var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            self.applyOperatorCookie(to: &request)
            self.task = self.session.dataTask(with: request) { [weak self] data, response, error in
                let payload = StationBridgeStatus.reading(data: data, response: response, error: error)
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.generation == generation, self.pollID == id else { return }
                    self.task = nil
                    update(payload)
                }
            }
            self.task?.resume()
        }
        let timer = Timer(timeInterval: 1, repeats: true) { _ in poll() }
        self.timer = timer
        RunLoop.main.add(timer, forMode: .common)
        poll()
    }

    func stop() {
        generation = UUID()
        timer?.invalidate()
        timer = nil
        task?.cancel()
        task = nil
        jogTask?.cancel()
        jogTask = nil
        signInTask?.cancel()
        signInTask = nil
        operatorCookie = nil
        jogURL = nil
    }

    private func applyOperatorCookie(to request: inout URLRequest) {
        guard let url = request.url, Self.origin(for: url) == operatorOrigin, let cookie = operatorCookie,
              cookie.expiresDate.map({ $0 > Date() }) ?? true else { return }
        request.setValue("\(cookie.name)=\(cookie.value)", forHTTPHeaderField: "Cookie")
    }

    func signIn(password: String, complete: @escaping (String?) -> Void) {
        guard let origin = operatorOrigin, let url = URL(string: origin + "/operator"),
              signInTask == nil, jogTask == nil else {
            complete("Connect to a private HTTPS Station Bridge first.")
            return
        }
        // Encode the password as a form value, including '+' or '&' in the password.
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
        guard (1...128).contains(password.utf8.count), let encoded = password.addingPercentEncoding(withAllowedCharacters: allowed) else {
            complete("Enter your Station Bridge operator password.")
            return
        }
        var request = URLRequest(url: url, timeoutInterval: 6)
        request.httpMethod = "POST"
        request.setValue(origin, forHTTPHeaderField: "Origin")
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("password=\(encoded)".utf8)
        applyOperatorCookie(to: &request)
        let generation = self.generation
        signInTask = session.dataTask(with: request) { [weak self] _, response, error in
            let http = response as? HTTPURLResponse
            let headers = (http?.allHeaderFields as? [String: String]) ?? [:]
            let cookie = http?.statusCode == 303 ? HTTPCookie.cookies(withResponseHeaderFields: headers, for: url)
                .first { $0.name == "__Host-dxcsb-operator" && $0.isSecure && $0.isHTTPOnly } : nil
            DispatchQueue.main.async { [weak self] in
                guard let self, self.generation == generation else { return }
                self.signInTask = nil
                if let cookie {
                    self.operatorCookie = cookie
                    complete(nil)
                } else if http?.statusCode == 401 {
                    complete("The Station Bridge operator password didn’t match.")
                } else if http?.statusCode == 429 {
                    complete("Station Bridge asked you to wait a moment before trying again.")
                } else if error is URLError {
                    complete("Could not reach or verify this Station Bridge. Check the address and certificate trust.")
                } else {
                    complete("Station Bridge could not start an operator session.")
                }
            }
        }
        signInTask?.resume()
    }

    func jog(_ parameters: [String: Any], nameEdit: Bool = false, complete: @escaping ([String: Any]) -> Void) {
        let action = parameters["action"] as? String
        let resource = nameEdit ? "memory-names" : action == nil ? "jog" : "memory"
        guard let url = jogURL, let endpoint = URL(string: "/api/v1/steppertune/" + resource, relativeTo: url)?.absoluteURL,
              jogTask == nil, (url.scheme == "http" || operatorCookie != nil), let origin = Self.origin(for: url) else {
            complete(["error": "Tuner controls require an operator connection and an idle tuner."])
            return
        }
        var body = parameters
        if !nameEdit { body["id"] = UUID().uuidString }
        guard let data = try? JSONSerialization.data(withJSONObject: body) else {
            complete(["error": "Invalid jog request."])
            return
        }
        pollID = UUID()
        task?.cancel()
        task = nil
        let generation = self.generation
        var request = URLRequest(url: endpoint, timeoutInterval: action == "recall" ? 190 : 17)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(origin, forHTTPHeaderField: "Origin")
        request.httpBody = data
        applyOperatorCookie(to: &request)
        jogTask = session.dataTask(with: request) { [weak self] data, response, error in
            let result: [String: Any]
            if error == nil, let http = response as? HTTPURLResponse, let data {
                if nameEdit, http.statusCode == 200, let names = try? JSONDecoder().decode(Snapshot.MemoryNames.self, from: data) {
                    result = ["memory_names": names.payload]
                } else if !nameEdit, http.statusCode == 200, let status = try? JSONDecoder().decode(Snapshot.StepperTune.self, from: data) {
                    result = ["reading": StationBridgeStatus.reading(status, canJog: true)]
                } else if http.statusCode == 403 {
                    result = ["error": "Station Bridge denied this operation. Sign in again before enabling controls."]
                } else if http.statusCode == 409, let message = String(data: data, encoding: .utf8) {
                    result = ["error": message.trimmingCharacters(in: .whitespacesAndNewlines)]
                } else {
                    result = ["error": "The Bridge could not confirm the operation. Check the reported position."]
                }
            } else {
                result = ["error": "The Bridge response was lost. Verify the positions before enabling motor controls again."]
            }
            DispatchQueue.main.async { [weak self] in
                guard let self, self.generation == generation else { return }
                self.jogTask = nil
                complete(result)
            }
        }
        jogTask?.resume()
    }

    private static func reading(data: Data?, response: URLResponse?, error: Error?) -> [String: Any] {
        guard error == nil, let response = response as? HTTPURLResponse else {
            return ["status": "bridge unreachable"]
        }
        guard response.statusCode == 200, let data,
              let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data) else {
            return ["status": "bridge invalid response"]
        }
        guard let stepper = snapshot.steppertune else { return ["status": "bridge no steppertune"] }
        var result=reading(stepper, canJog: snapshot.can_jog == true)
        // Keep operator authorization distinct from controller responsiveness.
        if stepper.status == "controller not responding" { result["can_jog"] = snapshot.can_jog == true }
        result["can_memory"]=snapshot.can_memory == true
        result["can_name_memory"]=snapshot.can_name_memory == true
        return result
    }

    private static func reading(_ stepper: Snapshot.StepperTune, canJog: Bool) -> [String: Any] {
        var reading: [String: Any] = ["status": stepper.status]
        if let names = stepper.memory_names, names.names.count == 16 { reading["memory_names"] = names.payload }
        if let steps = stepper.last_known_capacitor_steps, (0...9555).contains(steps) { reading["last_known_capacitor_steps"] = steps }
        if let steps = stepper.last_known_inductor_steps, (0...9200).contains(steps) { reading["last_known_inductor_steps"] = steps }
        guard stepper.status == "live" else { return reading }
        guard let bank = stepper.bank, (1...2).contains(bank),
              stepper.slot.map({ (1...8).contains($0) }) ?? true else {
            return ["status": "bridge invalid response"]
        }
        reading["bank"] = bank
        reading["can_jog"] = canJog
        if let slot = stepper.slot { reading["slot"] = slot }
        if let steps = stepper.capacitor_steps, (0...9555).contains(steps) { reading["capacitor_steps"] = steps }
        if let steps = stepper.inductor_steps, (0...9200).contains(steps) { reading["inductor_steps"] = steps }
        return reading
    }
}
