import AppKit
import SwiftUI

struct SubtitleSettingsView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                PageHeader(
                    title: "翻译语言",
                    subtitle: "改完保存即可，Chrome 插件下次打开视频时自动同步"
                )

                SectionCard(title: "翻译语言", subtitle: "字幕会翻译成这个语言") {
                    HStack(spacing: 12) {
                        Picker("翻译语言", selection: $model.targetLangDraft) {
                            ForEach(model.targetLanguages, id: \.id) { language in
                                Text(language.name).tag(language.id)
                            }
                        }
                        .labelsHidden()
                        .pickerStyle(.menu)
                        .frame(width: 220, alignment: .leading)
                        Spacer()
                    }
                }

                HStack(spacing: 10) {
                    Button {
                        model.savePreferences()
                    } label: {
                        if model.isSavingPreferences {
                            HStack(spacing: 6) {
                                ProgressView().controlSize(.small)
                                Text("保存中")
                            }
                        } else {
                            Text("保存并同步")
                        }
                    }
                    .flatButton(true)
                    .disabled(model.isSavingPreferences || !model.server.isRunning)

                    if !model.server.isRunning {
                        Text("服务未运行")
                            .font(.system(size: 11.5))
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                }

            }
            .padding(24)
        }
    }

}

struct HistoryView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                PageHeader(
                    title: "历史记录",
                    subtitle: "共 \(model.historyTotal) 条，已加载 \(model.jobs.count) 条"
                )

                SectionCard {
                    if model.jobs.isEmpty {
                        HStack(spacing: 8) {
                            Image(systemName: "clock.arrow.circlepath")
                                .foregroundStyle(.tertiary)
                            Text("还没有记录。打开 YouTube 视频，用插件生成一次字幕试试。")
                                .font(.system(size: 12))
                                .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 4)
                    } else {
                        VStack(spacing: 0) {
                            ForEach(model.jobs) { job in
                                HistoryRow(job: job)
                                if job.id != model.jobs.last?.id {
                                    Divider().opacity(0.35)
                                }
                            }
                        }
                    }
                }
                if model.historyCursor != nil {
                    Button(model.isLoadingHistory ? "加载中…" : "加载更多") {
                        model.loadMoreHistory()
                    }
                    .flatButton()
                    .disabled(model.isLoadingHistory || !model.server.isRunning)
                }
            }
            .padding(24)
        }
    }
}

struct HistoryRow: View {
    let job: JobSummary

    private var dateText: String {
        guard let createdAt = job.createdAt,
              let date = DateFormatting.parseISO8601(createdAt) else { return "" }
        return DateFormatting.monthDayTime(date)
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Circle()
                .fill(job.statusColor)
                .frame(width: 8, height: 8)

            VStack(alignment: .leading, spacing: 3) {
                Text(job.title?.isEmpty == false ? job.title! : "未命名视频")
                    .font(.system(size: 12.5, weight: .medium))
                    .lineLimit(1)
                HStack(spacing: 6) {
                    Text(job.statusLabel)
                    Text("·")
                    Text("\(job.sourceLang ?? "?") → \(job.targetLang ?? "?")")
                    if let model = job.model, !model.isEmpty {
                        Text("·")
                        Text(model)
                    }
                    if !dateText.isEmpty {
                        Text("·")
                        Text(dateText)
                    }
                }
                .font(.system(size: 10.5))
                .foregroundStyle(.secondary)
            }

            Spacer(minLength: 8)

            StopJobButton(job: job)
            if let urlString = job.url, let url = URL(string: urlString) {
                Button {
                    NSWorkspace.shared.open(url)
                } label: {
                    Label("打开", systemImage: "arrow.up.right.square")
                        .labelStyle(.titleAndIcon)
                }
                .buttonStyle(.link)
                .font(.system(size: 11.5))
            }
        }
        .padding(.vertical, 9)
    }
}
