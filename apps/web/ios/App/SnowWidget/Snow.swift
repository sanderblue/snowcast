import Foundation

/// Snowmaking rules, ported from packages/shared/src/index.ts so the widget agrees with the app. Keep the two in step.
enum Snow {
    /// Warmest wet bulb, in °F, that still makes snow with home equipment.
    static let snowLineF = 27.0
    static let names = ["Ideal", "Good", "Marginal", "Too warm"]

    static func toF(_ c: Double) -> Double { c * 9 / 5 + 32 }

    /// JavaScript's Math.round: halves round up, below zero too (Swift's .rounded() rounds them away from zero).
    static func jsRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

    private static func satVp(_ t: Double) -> Double { 6.112 * exp((17.62 * t) / (243.12 + t)) }

    /// Wet bulb in °C from air °C and relative humidity %, by solving the psychrometric equation at sea-level pressure.
    static func wetBulbC(_ tempC: Double, _ rh: Double) -> Double {
        let gamma = 0.000662 * 1013.25
        let e = max(0, min(100, rh)) / 100 * satVp(tempC)
        var lo = tempC - 60, hi = tempC
        for _ in 0..<30 {
            let mid = (lo + hi) / 2
            if satVp(mid) - gamma * (tempC - mid) > e { hi = mid } else { lo = mid }
        }
        return (lo + hi) / 2
    }

    /// 0 Ideal, 1 Good, 2 Marginal, 3 Too warm, on the whole-degree °F value people see.
    static func quality(_ wbC: Double) -> Int {
        let f = jsRound(toF(wbC))
        return f <= 20 ? 0 : f <= 24 ? 1 : f <= snowLineF ? 2 : 3
    }

    /// "27°" in the chosen unit.
    static func degrees(_ c: Double, unit: String) -> String { "\(Int(jsRound(unit == "C" ? c : toF(c))))°" }
}

/// One forecast hour: when it starts, and its wet bulb.
struct SnowHour: Codable {
    let start: Date
    let wbC: Double
}

/// What the widget says at one moment.
struct Verdict {
    let wbC: Double
    let q: Int
    let headline: String
    let detail: String
}

extension Snow {
    /// The answer at `now`, worded like the app's. `nowWbC` is the latest reading, used in place of the current hour's
    /// forecast; runs of snowmaking hours come from the hourly forecast, as in the app. Nil if the hours don't cover `now`.
    static func verdict(hours: [SnowHour], at now: Date, nowWbC: Double?, tz: TimeZone) -> Verdict? {
        guard let i = hours.lastIndex(where: { $0.start <= now }), now < hours[i].start.addingTimeInterval(3600) else { return nil }
        let wb = nowWbC ?? hours[i].wbC
        let q = quality(wb)
        let cold = { (k: Int) in quality(hours[k].wbC) < 3 }
        let when = { (k: Int) in phrase(hours[k].start, from: now, tz: tz) }
        if q < 3 {
            guard cold(i) else { return Verdict(wbC: wb, q: q, headline: q < 2 ? "Good to go" : "Worth a try", detail: "Turns warmer within the hour") }
            guard let end = hours[i...].firstIndex(where: { quality($0.wbC) == 3 }) else {
                return Verdict(wbC: wb, q: q, headline: q < 2 ? "Good to go" : "Worth a try", detail: "Cold all week")
            }
            return Verdict(wbC: wb, q: q, headline: q < 2 ? "Good to go" : "Worth a try", detail: "Cold until \(when(end))")
        }
        guard let start = hours.indices[i...].first(where: cold) else {
            return Verdict(wbC: wb, q: q, headline: "Too warm", detail: "Too warm for 7 days")
        }
        return Verdict(wbC: wb, q: q, headline: "Too warm", detail: start == i ? "Opens within the hour" : "Opens \(when(start))")
    }

    /// Quality of each of the next `count` hours, starting with the one that contains `now`.
    static func upcoming(_ hours: [SnowHour], at now: Date, count: Int = 12) -> [Int] {
        guard let i = hours.lastIndex(where: { $0.start <= now }) else { return [] }
        return hours[i..<min(hours.count, i + count)].map { quality($0.wbC) }
    }

    /// "today 6 AM", "tonight 9 PM", "tomorrow 6 AM", "Mon 6 AM", in the place's time zone.
    static func phrase(_ d: Date, from now: Date, tz: TimeZone) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = tz
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: d)).day ?? 0
        let h = cal.component(.hour, from: d)
        let time = "\(h % 12 == 0 ? 12 : h % 12) \(h < 12 ? "AM" : "PM")"
        let night = h >= 17
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US")
        f.timeZone = tz
        f.dateFormat = "EEE"
        let day = days == 0 ? (night ? "tonight" : "today") : days == 1 ? "tomorrow" : f.string(from: d)
        return "\(day) \(time)"
    }
}
