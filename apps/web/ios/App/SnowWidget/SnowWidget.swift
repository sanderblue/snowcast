import SwiftUI
import WidgetKit

/// The App Group the app writes the chosen place to (see App/SnowWidgetPlugin.swift).
private let shared = UserDefaults(suiteName: "group.com.sanderblue.snowcast")

struct SnowEntry: TimelineEntry {
    let date: Date
    let place: String
    let unit: String
    let verdict: Verdict?
    /// Shown instead of a verdict: no place picked yet, or no forecast.
    let note: String?
    /// Quality of each of the next 12 hours, from the current one.
    var next: [Int] = []
}

/// The last forecast that loaded, so the widget keeps working through a failed refresh.
private struct Cached: Codable {
    let lat: Double
    let lon: Double
    let tz: String
    let fetched: Date
    let nowWbC: Double
    let hours: [SnowHour]
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> SnowEntry {
        SnowEntry(date: .now, place: "Minnetonka", unit: "F",
                  verdict: Verdict(wbC: -6, q: 0, headline: "Make snow now.", detail: "Cold until tomorrow 9 AM"), note: nil,
                  next: [0, 0, 0, 0, 1, 1, 2, 3, 3, 3, 3, 3])
    }

    /// The gallery shows sample data; on the home screen the last forecast is shown until the timeline is ready.
    func getSnapshot(in context: Context, completion: @escaping (SnowEntry) -> Void) {
        guard !context.isPreview, let s = saved(), let f = cached(s.lat, s.lon), let tz = TimeZone(identifier: f.tz),
              let v = Snow.verdict(hours: f.hours, at: .now, nowWbC: nil, tz: tz) else { return completion(placeholder(in: context)) }
        completion(SnowEntry(date: .now, place: s.name, unit: s.unit, verdict: v, note: nil, next: Snow.upcoming(f.hours, at: .now)))
    }

    /// The place and unit the app last showed.
    private func saved() -> (lat: Double, lon: Double, name: String, unit: String)? {
        guard let p = shared?.dictionary(forKey: "place"), let lat = p["lat"] as? Double, let lon = p["lon"] as? Double else { return nil }
        return (lat, lon, (p["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Your location", p["unit"] as? String ?? "F")
    }

    /// The last forecast that loaded, if it is for this place.
    private func cached(_ lat: Double, _ lon: Double) -> Cached? {
        (shared?.data(forKey: "forecast")).flatMap { try? JSONDecoder().decode(Cached.self, from: $0) }.flatMap { $0.lat == lat && $0.lon == lon ? $0 : nil }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SnowEntry>) -> Void) {
        guard let place = saved() else {
            // The app reloads the widget when a place is picked, so there is nothing to wait for.
            let e = SnowEntry(date: .now, place: "Snowcast", unit: "F", verdict: nil, note: "Open Snowcast and pick a place.")
            return completion(Timeline(entries: [e], policy: .never))
        }
        let (lat, lon, name, unit) = place
        Task {
            let fresh = try? await fetch(lat: lat, lon: lon)
            if let fresh, let data = try? JSONEncoder().encode(fresh) { shared?.set(data, forKey: "forecast") }
            guard let f = fresh ?? cached(lat, lon), let tz = TimeZone(identifier: f.tz) else {
                let e = SnowEntry(date: .now, place: name, unit: unit, verdict: nil, note: "Can’t reach the forecast right now.")
                return completion(Timeline(entries: [e], policy: .after(.now.addingTimeInterval(15 * 60))))
            }
            // One entry now, then one at the start of each of the next 12 hours, so the answer changes on time.
            let now = Date.now
            let latest = now.timeIntervalSince(f.fetched) < 3600 ? f.nowWbC : nil
            let starts = [now] + f.hours.map(\.start).filter { $0 > now }.prefix(12)
            let entries = starts.enumerated().compactMap { k, d in
                Snow.verdict(hours: f.hours, at: d, nowWbC: k == 0 ? latest : nil, tz: tz)
                    .map { SnowEntry(date: d, place: name, unit: unit, verdict: $0, note: nil, next: Snow.upcoming(f.hours, at: d)) }
            }
            let retry = fresh == nil ? 15.0 * 60 : 3600
            completion(Timeline(entries: entries.isEmpty ? [SnowEntry(date: now, place: name, unit: unit, verdict: nil, note: "Can’t reach the forecast right now.")] : entries,
                                policy: .after(now.addingTimeInterval(retry))))
        }
    }

    /// The next 7 days of hourly temperature and humidity from Open-Meteo, as wet bulbs. Same service and rounding as the app.
    private func fetch(lat: Double, lon: Double) async throws -> Cached {
        struct Response: Decodable {
            struct Now: Decodable { let time: Double; let temperature_2m: Double; let relative_humidity_2m: Double }
            struct Hourly: Decodable { let time: [Double]; let temperature_2m: [Double?]; let relative_humidity_2m: [Double?] }
            let timezone: String
            let current: Now
            let hourly: Hourly
        }
        let round = { (x: Double) in String(Snow.jsRound(x * 100) / 100) }
        var url = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
        url.queryItems = [
            URLQueryItem(name: "latitude", value: round(lat)), URLQueryItem(name: "longitude", value: round(lon)),
            URLQueryItem(name: "current", value: "temperature_2m,relative_humidity_2m"),
            URLQueryItem(name: "hourly", value: "temperature_2m,relative_humidity_2m"),
            URLQueryItem(name: "forecast_days", value: "7"), URLQueryItem(name: "timezone", value: "auto"),
            URLQueryItem(name: "timeformat", value: "unixtime"),
        ]
        var req = URLRequest(url: url.url!)
        req.timeoutInterval = 15
        let (data, res) = try await URLSession.shared.data(for: req)
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        let r = try JSONDecoder().decode(Response.self, from: data)
        let h = r.hourly
        let hours = h.time.indices.compactMap { i -> SnowHour? in
            guard i < h.temperature_2m.count, i < h.relative_humidity_2m.count,
                  let t = h.temperature_2m[i], let rh = h.relative_humidity_2m[i] else { return nil }
            return SnowHour(start: Date(timeIntervalSince1970: h.time[i]), wbC: Snow.wetBulbC(t, rh))
        }
        return Cached(lat: lat, lon: lon, tz: r.timezone, fetched: .now,
                      nowWbC: Snow.wetBulbC(r.current.temperature_2m, r.current.relative_humidity_2m), hours: hours)
    }
}

/// The app's colors (globals.css).
private let navy = Color(red: 8 / 255, green: 23 / 255, blue: 46 / 255)
private let deep = Color(red: 17 / 255, green: 44 / 255, blue: 86 / 255)
private let mute = Color(red: 157 / 255, green: 178 / 255, blue: 209 / 255)
private let zone = [Color.white, Color(red: 143 / 255, green: 214 / 255, blue: 1), Color(red: 92 / 255, green: 143 / 255, blue: 220 / 255),
                    Color(red: 1, green: 111 / 255, blue: 97 / 255)]
/// Traffic light for the answer, as in the app: green for ideal or good, yellow for marginal, red for too warm.
private let go = Color(red: 74 / 255, green: 222 / 255, blue: 128 / 255)
private let light = [go, go, Color(red: 250 / 255, green: 204 / 255, blue: 21 / 255), zone[3]]

struct SnowView: View {
    let entry: SnowEntry

    var body: some View {
        let q = entry.verdict?.q ?? 2
        VStack(alignment: .leading, spacing: 0) {
            Text(entry.place.uppercased()).font(.caption2.weight(.bold)).tracking(1).foregroundStyle(mute).lineLimit(1)
            Spacer(minLength: 2)
            if let v = entry.verdict {
                HStack(spacing: 6) {
                    Circle().fill(light[v.q]).frame(width: 9, height: 9)
                        .background(Circle().fill(light[v.q].opacity(0.3)).frame(width: 14, height: 14))
                    Text(v.headline).font(.system(size: 17, weight: .bold).width(.condensed)).foregroundStyle(.white)
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    // The number fades into its band's colour: red runs warm, white runs cold.
                    Text(Snow.degrees(v.wbC, unit: entry.unit))
                        .font(.system(size: 50, weight: .heavy).width(.condensed)).monospacedDigit().fixedSize()
                        .foregroundStyle(LinearGradient(colors: [.white, .white, zone[v.q]], startPoint: .top, endPoint: .bottom))
                    VStack(alignment: .leading, spacing: 0) {
                        Text(Snow.names[v.q].uppercased()).font(.system(size: 10, weight: .heavy)).tracking(0.8).foregroundStyle(zone[v.q])
                        Text("wet bulb").font(.system(size: 10, weight: .medium)).foregroundStyle(mute)
                    }
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .padding(.bottom, 7)
                }
                Text(v.detail).font(.caption2.weight(.medium)).foregroundStyle(mute).lineLimit(1).minimumScaleFactor(0.75)
                Spacer(minLength: 6)
                if !entry.next.isEmpty { Strip(next: entry.next) }
            } else {
                Text(entry.note ?? "").font(.system(size: 17, weight: .bold).width(.condensed)).foregroundStyle(.white)
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        // A white glow reads as grey: the coldest band glows icy blue instead.
        .widgetBackground(Backdrop(glow: zone[max(q, 1)]))
    }
}

/// The next 12 hours as a row of bars: lit when snowmaking works, dim when too warm.
private struct Strip: View {
    let next: [Int]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(next.enumerated()), id: \.offset) { k, q in
                Capsule().fill(q == 3 ? Color.white.opacity(0.14) : zone[q])
                    .frame(height: k == 0 ? 8 : 5)
            }
        }
        .frame(height: 8, alignment: .bottom)
        .accessibilityLabel("Next 12 hours: \(next.filter { $0 < 3 }.count) snowmaking hours")
    }
}

/// Night-sky gradient, a glow in the band's colour, and a large faint snowflake.
private struct Backdrop: View {
    let glow: Color

    var body: some View {
        ZStack {
            LinearGradient(colors: [deep, navy], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [glow.opacity(0.42), .clear], center: .topTrailing, startRadius: 0, endRadius: 150)
            Image(systemName: "snowflake").font(.system(size: 120, weight: .ultraLight)).foregroundStyle(.white.opacity(0.07))
                .rotationEffect(.degrees(12)).offset(x: 58, y: -42)
        }
    }
}

private extension View {
    /// iOS 17 draws the widget's background itself; before that the view paints it.
    @ViewBuilder func widgetBackground(_ background: some View) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(for: .widget) { background }
        } else {
            padding().background(background)
        }
    }
}

@main
struct SnowWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "SnowWidget", provider: Provider()) { SnowView(entry: $0) }
            .configurationDisplayName("Snowmaking")
            .description("Whether it’s cold enough to make snow, and when that changes.")
            .supportedFamilies([.systemSmall])
    }
}
