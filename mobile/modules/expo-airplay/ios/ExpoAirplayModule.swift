import ExpoModulesCore
import AVKit

public class ExpoAirplayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoAirplay")

    View(ExpoAirplayView.self) {
      Prop("prioritizesVideoDevices") { (view: ExpoAirplayView, prop: Bool) in
        view.setPrioritizesVideoDevices(prop)
      }

      Prop("tintColor") { (view: ExpoAirplayView, color: UIColor?) in
        view.setTintColor(color)
      }

      Prop("activeTintColor") { (view: ExpoAirplayView, color: UIColor?) in
        view.setActiveTintColor(color)
      }
    }
  }
}
