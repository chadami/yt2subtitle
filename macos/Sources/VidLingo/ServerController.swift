import Foundation

struct LogEntry: Identifiable, Equatable {
    let id: Int
    let text: String
}

/// Separate ObservableObject for streaming logs so stdout/stderr churn only
/// re-renders LogConsole instead of triggering global AppModel redraws.
@MainActor
final class LogStore: ObservableObject {
    @Published private(set) var entries: [LogEntry] = []
    private var nextID = 0
    private let maxLines = 800

    func append(lines: [String]) {
        guard !lines.isEmpty else { return }
        for line in lines where !line.isEmpty {
            nextID += 1
            entries.append(LogEntry(id: nextID, text: line))
        }
        if entries.count > maxLines {
            entries.removeFirst(entries.count - maxLines)
        }
    }

    func clear() {
        entries.removeAll()
    }
}

private final class LogFileWriter {
    private let queue = DispatchQueue(label: "com.vidlingo.log-writer", qos: .utility)
    private let maxFileBytes = 4 * 1024 * 1024
    private var handle: FileHandle?
    private var writtenBytes = 0

    func write(_ text: String, to url: URL) {
        let data = Data(text.utf8)
        guard !data.isEmpty else { return }
        queue.async { [weak self] in
            self?.writeSync(data, to: url)
        }
    }

    private func writeSync(_ data: Data, to url: URL) {
        if handle == nil {
            if let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
               let size = attributes[.size] as? Int {
                writtenBytes = size
            } else {
                writtenBytes = 0
            }
        }
        if writtenBytes + data.count > maxFileBytes {
            try? handle?.close()
            handle = nil
            try? FileManager.default.removeItem(at: url)
            writtenBytes = 0
        }
        if handle == nil {
            if !FileManager.default.fileExists(atPath: url.path) {
                FileManager.default.createFile(atPath: url.path, contents: nil)
            }
            handle = try? FileHandle(forWritingTo: url)
            _ = try? handle?.seekToEnd()
        }
        do {
            try handle?.write(contentsOf: data)
            writtenBytes += data.count
        } catch {
            try? handle?.close()
            handle = nil
        }
    }
}

private final class PipeLineBuffer: @unchecked Sendable {
    private let lock = NSLock()
    private var buffer = Data()

    func appendAndTakeComplete(_ data: Data) -> Data {
        lock.lock()
        defer { lock.unlock() }
        buffer.append(data)
        if let lastNewline = buffer.lastIndex(of: 10) {
            let splitEnd = buffer.index(after: lastNewline)
            let complete = buffer.subdata(in: buffer.startIndex..<splitEnd)
            buffer.removeSubrange(buffer.startIndex..<splitEnd)
            return complete
        }
        if buffer.count > 16 * 1024 {
            let complete = buffer
            buffer.removeAll()
            return complete
        }
        return Data()
    }

    func takeRemainder() -> Data {
        lock.lock()
        defer { lock.unlock() }
        let remainder = buffer
        buffer.removeAll()
        return remainder
    }
}

@MainActor
final class ServerController: ObservableObject {
    enum State: Equatable {
        case stopped
        case starting
        case running
        case failed(String)

        var label: String {
            switch self {
            case .stopped: return "已停止"
            case .starting: return "启动中"
            case .running: return "运行中"
            case .failed: return "异常"
            }
        }
    }

    struct LaunchOptions {
        var config: AppConfig
        var apiKey: String
        var googleKey: String
        var localToken: String
    }

    @Published private(set) var state: State = .stopped
    @Published private(set) var port: Int = 3000
    let logStore = LogStore()

    private let logWriter = LogFileWriter()
    private var process: Process?
    private var healthTask: Task<Void, Never>?
    private var restartTask: Task<Void, Never>?
    private var autoRestartTask: Task<Void, Never>?
    private var lastOptions: LaunchOptions?
    private var intentionalStop = false
    private var restartAttempts = 0

    var baseURL: String { "http://127.0.0.1:\(port)" }

    var isRunning: Bool {
        if case .running = state { return true }
        return false
    }

    func start(options: LaunchOptions) {
        autoRestartTask?.cancel()
        autoRestartTask = nil
        guard process == nil else { return }
        lastOptions = options
        intentionalStop = false
        port = options.config.port
        state = .starting
        append("[system] 正在启动本机服务 · 端口 \(options.config.port)")

        guard let resources = Bundle.main.resourceURL else {
            state = .failed("找不到应用资源目录")
            return
        }
        let runtime = resources.appendingPathComponent("runtime", isDirectory: true)
        let node = runtime.appendingPathComponent("node")
        let appDir = runtime.appendingPathComponent("app", isDirectory: true)
        let entry = appDir.appendingPathComponent("dist/start-local.js")

        guard FileManager.default.isExecutableFile(atPath: node.path),
              FileManager.default.fileExists(atPath: entry.path) else {
            state = .failed("运行时缺失，请重新构建应用（npm run build:mac）")
            append("[system] 缺少运行时：\(node.path)")
            return
        }

        let process = Process()
        process.executableURL = node
        process.arguments = [entry.path]
        process.currentDirectoryURL = appDir

        var environment = ProcessInfo.processInfo.environment
        environment["HOST"] = "127.0.0.1"
        environment["PORT"] = String(options.config.port)
        environment["NODE_ENV"] = "production"
        environment["DATA_DIR"] = AppPaths.dataDir.path
        environment["LOCAL_TOKEN"] = options.localToken
        environment["LOCAL_AI_PROVIDER"] = options.config.effectiveProvider
        environment["LOCAL_AI_API_KEY"] = options.apiKey
        environment["LOCAL_AI_MODEL"] = options.config.model
        environment["LOCAL_AI_BASE_URL"] = options.config.useCustomEndpoint
            ? options.config.baseUrl.trimmingCharacters(in: .whitespacesAndNewlines)
            : ""
        environment["LOCAL_MT_PROVIDER"] = options.config.machineTranslationProvider
        environment["LOCAL_TRANSLATE_HELPER"] = runtime
            .appendingPathComponent("bin/vidlingo-translate")
            .path
        environment["GOOGLE_CLOUD_TRANSLATION_API_KEY"] = options.config.googleTranslationEnabled ? options.googleKey : ""
        environment["EXTENSION_ORIGIN"] = "*"
        environment["WORKER_CONCURRENCY"] = "2"
        environment["APP_VERSION"] = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
        environment["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
        process.environment = environment

        let outputPipe = Pipe()
        let errorPipe = Pipe()
        process.standardOutput = outputPipe
        process.standardError = errorPipe
        attach(pipe: outputPipe)
        attach(pipe: errorPipe)

        process.terminationHandler = { [weak self] finished in
            let exitCode = finished.terminationStatus
            Task { @MainActor in
                self?.handleTermination(for: finished, exitCode: exitCode)
            }
        }

        do {
            try process.run()
            self.process = process
        } catch {
            state = .failed("无法启动运行时：\(error.localizedDescription)")
            return
        }

        let expectedProcess = process
        let token = options.localToken
        healthTask?.cancel()
        healthTask = Task { [weak self] in
            for _ in 0..<60 {
                if Task.isCancelled { return }
                try? await Task.sleep(nanoseconds: 500_000_000)
                guard let self, self.process === expectedProcess else { return }
                if await LocalAPI.health(base: self.baseURL, token: token) {
                    if self.process === expectedProcess && expectedProcess.isRunning {
                        self.state = .running
                        self.restartAttempts = 0
                        self.append("[system] 服务已就绪 · \(self.baseURL)")
                    }
                    return
                }
            }
            guard let self, self.process === expectedProcess else { return }
            self.state = .failed("启动超时，请查看日志")
        }
    }

    func stop() {
        intentionalStop = true
        healthTask?.cancel()
        healthTask = nil
        restartTask?.cancel()
        restartTask = nil
        autoRestartTask?.cancel()
        autoRestartTask = nil
        guard let process else {
            state = .stopped
            return
        }
        append("[system] 正在停止服务")
        process.terminate()
        let pid = process.processIdentifier
        DispatchQueue.global().asyncAfter(deadline: .now() + 4) {
            if process.isRunning {
                kill(pid, SIGKILL)
            }
        }
    }

    /// Blocks until the child is gone. Used when the app itself is terminating,
    /// otherwise the old server can still hold port 3000 when the next launch starts.
    func stopAndWait(timeout: TimeInterval = 5) {
        let runningProcess = process
        stop()
        guard let runningProcess else { return }
        let deadline = Date().addingTimeInterval(timeout)
        while runningProcess.isRunning && Date() < deadline {
            Thread.sleep(forTimeInterval: 0.05)
        }
        if runningProcess.isRunning {
            kill(runningProcess.processIdentifier, SIGKILL)
            let killDeadline = Date().addingTimeInterval(0.5)
            while runningProcess.isRunning && Date() < killDeadline {
                Thread.sleep(forTimeInterval: 0.02)
            }
        }
        if self.process === runningProcess {
            self.process = nil
        }
    }

    func restart(options: LaunchOptions) {
        let previousProcess = process
        stop()
        let deadline = Date().addingTimeInterval(5)
        restartTask = Task { [weak self] in
            while let self, !Task.isCancelled, Date() < deadline {
                let stillRunning = previousProcess?.isRunning == true
                if self.process == nil && !stillRunning { break }
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            guard let self, !Task.isCancelled else { return }
            if let previousProcess, previousProcess.isRunning {
                kill(previousProcess.processIdentifier, SIGKILL)
            }
            if self.process === previousProcess {
                self.process = nil
            }
            self.start(options: options)
        }
    }

    func clearLogs() {
        logStore.clear()
    }

    private func handleTermination(for finished: Process, exitCode: Int32) {
        guard self.process === finished else { return }
        process = nil
        healthTask?.cancel()
        healthTask = nil

        if intentionalStop {
            state = .stopped
            return
        }

        if exitCode == 0 {
            state = .stopped
            return
        }

        append("[system] 服务退出，代码 \(exitCode)")
        if restartAttempts < 5, let options = lastOptions {
            restartAttempts += 1
            append("[system] 尝试自动重启（第 \(restartAttempts) 次）")
            state = .starting
            autoRestartTask?.cancel()
            autoRestartTask = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                guard let self, !Task.isCancelled, !self.intentionalStop else { return }
                self.start(options: options)
            }
        } else {
            state = .failed("服务进程已退出（代码 \(exitCode)），请查看日志")
        }
    }

    private func attach(pipe: Pipe) {
        let lineBuffer = PipeLineBuffer()
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty {
                handle.readabilityHandler = nil
                try? handle.close()
                let remainder = lineBuffer.takeRemainder()
                if !remainder.isEmpty {
                    let text = String(decoding: remainder, as: UTF8.self)
                    Task { @MainActor in self?.append(text) }
                }
                return
            }
            let complete = lineBuffer.appendAndTakeComplete(data)
            if !complete.isEmpty {
                let text = String(decoding: complete, as: UTF8.self)
                Task { @MainActor in self?.append(text) }
            }
        }
    }

    private func append(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let lines = trimmed.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        logStore.append(lines: lines)
        let fileText = text.hasSuffix("\n") ? text : text + "\n"
        logWriter.write(fileText, to: AppPaths.logFile)
    }
}
