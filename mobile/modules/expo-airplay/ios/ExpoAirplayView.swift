import ExpoModulesCore
import AVKit
import UIKit

public class ExpoAirplayView: ExpoView {
  let routePickerView = AVRoutePickerView()

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = true
    routePickerView.isUserInteractionEnabled = true
    routePickerView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(routePickerView)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    routePickerView.frame = bounds
  }

  func setPrioritizesVideoDevices(_ value: Bool) {
    if #available(iOS 13.0, *) {
      routePickerView.prioritizesVideoDevices = value
    }
  }

  func setTintColor(_ color: UIColor?) {
    if let color = color {
      routePickerView.tintColor = color
    }
  }

  func setActiveTintColor(_ color: UIColor?) {
    if let color = color {
      if #available(iOS 13.0, *) {
        routePickerView.activeTintColor = color
      }
    }
  }
}
