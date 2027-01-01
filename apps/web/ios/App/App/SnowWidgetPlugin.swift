import Capacitor
import StoreKit
import UserNotifications
import WidgetKit

/// Hands the place shown in the app to the home-screen widget, through the App Group both targets share, shows
/// Apple's rating dialog (src/lib/rating.ts decides when), signs this phone up for cold-enough alerts, and gives a small
/// tap under the finger when a control moves (src/lib/haptics.ts).
@objc(SnowWidgetPlugin)
public class SnowWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SnowWidgetPlugin"
    public let jsName = "SnowWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setPlace", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "askForRating", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAlerts", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        bridge?.notificationRouter.pushNotificationHandler = self
    }

    @objc func setPlace(_ call: CAPPluginCall) {
        guard let lat = call.getDouble("lat"), let lon = call.getDouble("lon"), (-90...90).contains(lat), (-180...180).contains(lon),
              let defaults = UserDefaults(suiteName: "group.com.sanderblue.snowcast") else {
            return call.reject("needs lat and lon, and the App Group")
        }
        let place: [String: Any] = [
            "name": String(call.getString("name", "").prefix(80)),
            "lat": lat,
            "lon": lon,
            "unit": call.getString("unit") == "C" ? "C" : "F",
        ]
        // Only a real change refreshes the widget: WidgetKit limits how often it may reload.
        if NSDictionary(dictionary: place).isEqual(to: defaults.dictionary(forKey: "place") ?? [:]) { return call.resolve() }
        defaults.set(place, forKey: "place")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func tap(_ call: CAPPluginCall) {
        let tick = call.getString("style") == "tick"
        DispatchQueue.main.async {
            if tick { UISelectionFeedbackGenerator().selectionChanged() } else { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
            call.resolve()
        }
    }

    @objc func askForRating(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else { return call.reject("no window") }
            AppStore.requestReview(in: scene)
            call.resolve()
        }
    }
}

/// Without this iOS stays silent about an alert that arrives while the app is open, and there is only one per cold spell.
extension SnowWidgetPlugin: NotificationHandlerProtocol {
    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
    public func didReceive(response: UNNotificationResponse) {}
}

extension SnowWidgetPlugin {
    /// The alert server (apps/alerts). A debug build can be pointed at one on this Mac with ALERTS_URL.
    private static var server: URL {
        #if DEBUG
        if let local = ProcessInfo.processInfo.environment["ALERTS_URL"].flatMap(URL.init) { return local }
        #endif
        return URL(string: "https://alerts.sanderblue.com")!
    }

    /// Asks to be told when the place reaches `line` °F wet bulb; 0 stops the alerts and deletes this phone from the server.
    @objc func setAlerts(_ call: CAPPluginCall) {
        let line = call.getInt("line") ?? 0
        Task {
            do {
                if line > 0, try await !UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) {
                    return call.reject("notifications are off", "DENIED")
                }
                let token = try await PushToken.get().map { String(format: "%02x", $0) }.joined()
                var req = URLRequest(url: Self.server.appendingPathComponent("devices/\(token)"))
                req.timeoutInterval = 15
                req.httpMethod = line > 0 ? "PUT" : "DELETE"
                if line > 0 {
                    #if DEBUG
                    let sandbox = true
                    #else
                    let sandbox = false
                    #endif
                    req.httpBody = try JSONSerialization.data(withJSONObject: [
                        "line": line, "lat": call.getDouble("lat") ?? 0, "lon": call.getDouble("lon") ?? 0,
                        "name": call.getString("name", ""), "unit": call.getString("unit", "F"), "sandbox": sandbox,
                    ])
                }
                let (_, res) = try await URLSession.shared.data(for: req)
                guard (res as? HTTPURLResponse)?.statusCode == 204 else { throw URLError(.badServerResponse) }
                if line == 0 { await UIApplication.shared.unregisterForRemoteNotifications() }
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}

/// This phone's address for pushes. Apple says to ask for it each time rather than keep it; AppDelegate receives the answer.
@MainActor
enum PushToken {
    private static var waiting: [CheckedContinuation<Data, Error>] = []
    private static var timeout: Task<Void, Error>?

    static func get() async throws -> Data {
        try await withCheckedThrowingContinuation { c in
            waiting.append(c)
            UIApplication.shared.registerForRemoteNotifications()
            // iOS says nothing at all when it has no connection.
            timeout?.cancel()
            timeout = Task {
                try await Task.sleep(nanoseconds: 15_000_000_000)
                arrived(.failure(URLError(.timedOut)))
            }
        }
    }

    static func arrived(_ result: Result<Data, Error>) {
        timeout?.cancel()
        waiting.forEach { $0.resume(with: result) }
        waiting = []
    }
}
