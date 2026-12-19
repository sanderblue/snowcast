import Capacitor
import WidgetKit

/// Hands the place shown in the app to the home-screen widget, through the App Group both targets share.
@objc(SnowWidgetPlugin)
public class SnowWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SnowWidgetPlugin"
    public let jsName = "SnowWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setPlace", returnType: CAPPluginReturnPromise)
    ]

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
}
