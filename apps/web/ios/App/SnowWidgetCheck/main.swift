// Self-check for the widget's snowmaking rules (SnowWidget/Snow.swift), the same cases as packages/shared/src/index.spec.ts.
// Run from apps/web/ios/App: swiftc SnowWidget/Snow.swift SnowWidgetCheck/main.swift -o /tmp/snowcheck && /tmp/snowcheck
import Foundation

let toC = { (f: Double) in (f - 32) * 5 / 9 }
func check(_ ok: Bool, _ what: String) { if !ok { print("FAIL:", what); exit(1) } }

check(abs(Snow.wetBulbC(20, 50) - 13.8) < 0.05, "20°C at 50% is 13.8°C wet bulb")
check(abs(Snow.wetBulbC(-5, 100) + 5) < 0.001, "wet bulb equals air at 100%")
for (t, rh, chart) in [(20.0, 10.0, 14.0), (24, 50, 20), (28, 40, 23), (32, 60, 28), (36, 30, 28), (40, 100, 40)] {
    check(abs(Snow.toF(Snow.wetBulbC(toC(t), rh)) - chart) < 0.75, "Snow at Home chart \(t)°F \(rh)%")
}
check(Snow.quality(Snow.wetBulbC(toC(32), 60)) == 3, "32°F at 60% is too warm")
check(Snow.quality(toC(20)) == 0 && Snow.quality(toC(24)) == 1 && Snow.quality(toC(27)) == 2, "band edges")
check(Snow.quality(toC(27.4)) == 2 && Snow.quality(toC(27.5)) == 3, "rounds like the app")
check(Snow.degrees(-0.5, unit: "C") == "0°" && Snow.degrees(-1.5, unit: "C") == "-1°", "rounds halves up below zero")

// Verdicts over a made-up day in Denver: warm until 18:00, cold 18:00 to 03:00, warm after.
let tz = TimeZone(identifier: "America/Denver")!
var cal = Calendar(identifier: .gregorian); cal.timeZone = tz
let noon = cal.date(from: DateComponents(year: 2026, month: 12, day: 19, hour: 12))!
let hours = (0..<48).map { k in SnowHour(start: noon.addingTimeInterval(Double(k) * 3600), wbC: (6...14).contains(k) ? toC(22) : toC(35)) }
let at = { (k: Double) in noon.addingTimeInterval(k * 3600) }
let v1 = Snow.verdict(hours: hours, at: at(0.5), nowWbC: nil, tz: tz)!
check(v1.headline == "Too warm" && v1.detail == "Opens tonight 6 PM", "warm: \(v1.detail)")
let v2 = Snow.verdict(hours: hours, at: at(7), nowWbC: nil, tz: tz)!
check(v2.headline == "Good to go" && v2.detail == "Cold until tomorrow 3 AM" && v2.q == 1, "cold: \(v2.detail)")
let v3 = Snow.verdict(hours: hours, at: at(20), nowWbC: nil, tz: tz)!
check(v3.headline == "Too warm" && v3.detail == "Too warm for 7 days", "no more cold: \(v3.headline)")
check(Snow.verdict(hours: hours, at: at(48.5), nowWbC: nil, tz: tz) == nil, "no verdict past the forecast")
print("Snow.swift: all checks pass")
