import Foundation

@MainActor
enum DateFormatting {
    private static let isoFractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let isoStandard: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    private static let shortDateTime: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "MM-dd HH:mm"
        return formatter
    }()

    private static let relativeShortFormatter: RelativeDateTimeFormatter = {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.unitsStyle = .short
        return formatter
    }()

    private static let relativeFullFormatter: RelativeDateTimeFormatter = {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "zh-Hans")
        return formatter
    }()

    static func parseISO8601(_ value: String) -> Date? {
        isoFractional.date(from: value) ?? isoStandard.date(from: value)
    }

    static func monthDayTime(_ date: Date) -> String {
        shortDateTime.string(from: date)
    }

    static func relativeShort(_ date: Date) -> String {
        relativeShortFormatter.localizedString(for: date, relativeTo: Date())
    }

    static func relativeFull(_ date: Date) -> String {
        relativeFullFormatter.localizedString(for: date, relativeTo: Date())
    }
}
