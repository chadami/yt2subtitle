import Foundation
import Translation

struct HelperInput: Decodable {
    let id: String?
    let source: String
    let target: String
    let texts: [String]?
    let stream: Bool?
}

struct HelperOutput: Encodable {
    var id: String?
    let ok: Bool
    var status: String?
    var translations: [String]?
    var error: String?
    var index: Int?
    var done: Bool?
}

@available(macOS 26.0, *)
final class SessionCache {
    private var installedPairs: Set<String> = []
    private var sessions: [String: TranslationSession] = [:]

    func key(source: String, target: String) -> String {
        "\(source)->\(target)"
    }

    func ensureInstalled(source: String, target: String) async -> (ok: Bool, statusText: String, error: String?) {
        let pairKey = key(source: source, target: target)
        if installedPairs.contains(pairKey) {
            return (true, "installed", nil)
        }
        let availability = LanguageAvailability()
        let status = await availability.status(
            from: Locale.Language(identifier: source),
            to: Locale.Language(identifier: target)
        )
        let statusText = TranslateHelper.describe(status)
        if statusText == "unsupported" {
            return (false, statusText, "unsupported")
        }
        if statusText != "installed" {
            return (false, statusText, "not_installed")
        }
        installedPairs.insert(pairKey)
        return (true, statusText, nil)
    }

    func session(source: String, target: String) -> TranslationSession {
        let pairKey = key(source: source, target: target)
        if let existing = sessions[pairKey] {
            return existing
        }
        let created = TranslationSession(
            installedSource: Locale.Language(identifier: source),
            target: Locale.Language(identifier: target)
        )
        sessions[pairKey] = created
        return created
    }

    func evict(source: String, target: String) {
        let pairKey = key(source: source, target: target)
        installedPairs.remove(pairKey)
        sessions.removeValue(forKey: pairKey)
    }
}

@main
struct TranslateHelper {
    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.withoutEscapingSlashes]
        return encoder
    }()

    static func main() async {
        signal(SIGPIPE, SIG_IGN)
        if CommandLine.arguments.contains("--daemon") {
            await runDaemon()
            return
        }
        let data: Data
        do {
            data = try FileHandle.standardInput.readToEnd() ?? Data()
        } catch {
            emit(HelperOutput(ok: false, error: "read_failed"))
            return
        }
        guard let input = try? JSONDecoder().decode(HelperInput.self, from: data) else {
            emit(HelperOutput(ok: false, error: "invalid_input"))
            return
        }
        if #available(macOS 26.0, *) {
            let cache = SessionCache()
            let output = await handleRequest(input, cache: cache)
            emit(output)
        } else {
            emit(HelperOutput(id: input.id, ok: false, status: "unsupported", error: "macos_version"))
        }
    }

    static func runDaemon() async {
        if #available(macOS 26.0, *) {
            let cache = SessionCache()
            do {
                for try await line in FileHandle.standardInput.bytes.lines {
                    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                    if trimmed.isEmpty { continue }
                    guard let data = trimmed.data(using: .utf8),
                          let input = try? JSONDecoder().decode(HelperInput.self, from: data) else {
                        if !emit(HelperOutput(ok: false, error: "invalid_input")) {
                            break
                        }
                        continue
                    }
                    let output = await handleRequest(input, cache: cache)
                    if !emit(output) {
                        break
                    }
                }
            } catch {
                _ = emit(HelperOutput(ok: false, error: "read_failed"))
            }
        } else {
            do {
                for try await line in FileHandle.standardInput.bytes.lines {
                    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                    if trimmed.isEmpty { continue }
                    let requestId = trimmed.data(using: .utf8)
                        .flatMap { try? JSONDecoder().decode(HelperInput.self, from: $0) }?
                        .id
                    if !emit(HelperOutput(id: requestId, ok: false, status: "unsupported", error: "macos_version")) {
                        break
                    }
                }
            } catch {
                _ = emit(HelperOutput(ok: false, error: "read_failed"))
            }
        }
    }

    @discardableResult
    static func emit(_ output: HelperOutput) -> Bool {
        let data = (try? encoder.encode(output)) ?? Data(#"{"ok":false,"error":"encode_failed"}"#.utf8)
        do {
            try FileHandle.standardOutput.write(contentsOf: data + Data([10]))
            return true
        } catch {
            return false
        }
    }

    @available(macOS 26.0, *)
    static func handleRequest(_ input: HelperInput, cache: SessionCache) async -> HelperOutput {
        let check = await cache.ensureInstalled(source: input.source, target: input.target)
        let statusText = check.statusText
        if !check.ok {
            return HelperOutput(id: input.id, ok: false, status: statusText, error: check.error)
        }
        guard let texts = input.texts, !texts.isEmpty else {
            return HelperOutput(id: input.id, ok: true, status: statusText, translations: [])
        }

        let session = cache.session(source: input.source, target: input.target)
        if input.stream == true {
            let immediateCount = min(2, texts.count)
            for index in 0..<immediateCount {
                let text = texts[index]
                do {
                    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        guard emit(HelperOutput(id: input.id, ok: true, status: statusText, translations: [text], index: index)) else {
                            return HelperOutput(id: input.id, ok: false, status: statusText, error: "broken_pipe")
                        }
                        continue
                    }
                    let response = try await session.translate(text)
                    guard !response.targetText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                        return HelperOutput(id: input.id, ok: false, status: statusText, error: "incomplete_response")
                    }
                    guard emit(HelperOutput(id: input.id, ok: true, status: statusText, translations: [response.targetText], index: index)) else {
                        return HelperOutput(id: input.id, ok: false, status: statusText, error: "broken_pipe")
                    }
                } catch {
                    let errorCode = describeError(error)
                    if errorCode == "not_installed" {
                        cache.evict(source: input.source, target: input.target)
                    }
                    return HelperOutput(id: input.id, ok: false, status: statusText, error: errorCode)
                }
            }

            let batchSize = 8
            var index = immediateCount
            while index < texts.count {
                let end = min(index + batchSize, texts.count)
                let chunk = Array(texts[index..<end])
                let requests = chunk.enumerated().compactMap { offset, text -> TranslationSession.Request? in
                    guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
                    return TranslationSession.Request(sourceText: text, clientIdentifier: String(offset))
                }
                do {
                    var byOffset: [Int: String] = [:]
                    if !requests.isEmpty {
                        let responses = try await session.translations(from: requests)
                        for response in responses {
                            guard let id = response.clientIdentifier, let position = Int(id) else { continue }
                            byOffset[position] = response.targetText
                        }
                    }
                    for offset in 0..<chunk.count {
                        let original = chunk[offset]
                        let outText: String
                        if original.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            outText = original
                        } else {
                            guard let translatedText = byOffset[offset],
                                  !translatedText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                                return HelperOutput(id: input.id, ok: false, status: statusText, error: "incomplete_response")
                            }
                            outText = translatedText
                        }
                        guard emit(HelperOutput(id: input.id, ok: true, status: statusText, translations: [outText], index: index + offset)) else {
                            return HelperOutput(id: input.id, ok: false, status: statusText, error: "broken_pipe")
                        }
                    }
                } catch {
                    let errorCode = describeError(error)
                    if errorCode == "not_installed" {
                        cache.evict(source: input.source, target: input.target)
                    }
                    return HelperOutput(id: input.id, ok: false, status: statusText, error: errorCode)
                }
                index = end
            }

            return HelperOutput(id: input.id, ok: true, status: statusText, done: true)
        }

        var translated: [String] = []
        translated.reserveCapacity(texts.count)

        // The framework works best with modest batches; keep order stable via clientIdentifier.
        let chunkSize = 40
        var index = 0
        while index < texts.count {
            let end = min(index + chunkSize, texts.count)
            let chunk = Array(texts[index..<end])
            let requests = chunk.enumerated().compactMap { offset, text -> TranslationSession.Request? in
                guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
                return TranslationSession.Request(sourceText: text, clientIdentifier: String(offset))
            }
            do {
                var byIndex: [Int: String] = [:]
                if !requests.isEmpty {
                    let responses = try await session.translations(from: requests)
                    for response in responses {
                        guard let id = response.clientIdentifier, let position = Int(id) else { continue }
                        byIndex[position] = response.targetText
                    }
                }
                for offset in 0..<chunk.count {
                    let original = chunk[offset]
                    if original.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        translated.append(original)
                        continue
                    }
                    guard let text = byIndex[offset], !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                        return HelperOutput(id: input.id, ok: false, status: statusText, error: "incomplete_response")
                    }
                    translated.append(text)
                }
            } catch {
                let errorCode = describeError(error)
                if errorCode == "not_installed" {
                    cache.evict(source: input.source, target: input.target)
                }
                return HelperOutput(id: input.id, ok: false, status: statusText, error: errorCode)
            }
            index = end
        }

        return HelperOutput(id: input.id, ok: true, status: statusText, translations: translated)
    }

    @available(macOS 26.0, *)
    static func describe(_ status: LanguageAvailability.Status) -> String {
        switch status {
        case .installed: return "installed"
        case .supported: return "supported"
        case .unsupported: return "unsupported"
        @unknown default: return "unsupported"
        }
    }

    static func describeError(_ error: Error) -> String {
        let text = String(describing: error)
        if text.contains("notInstalled") { return "not_installed" }
        return text
    }
}
