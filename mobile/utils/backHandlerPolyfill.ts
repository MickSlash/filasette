import { BackHandler } from "react-native";

// Polyfill: BackHandler.removeEventListener was removed in modern React Native (RN 0.65+)
// in favor of subscription.remove(). Legacy libraries (such as react-native-modal) still
// call BackHandler.removeEventListener(...) upon unmounting, which throws:
// "TypeError: BackHandler.removeEventListener is not a function"
if (BackHandler && typeof (BackHandler as any).removeEventListener !== "function") {
  const handlerSubscriptions = new Map<any, { remove: () => void }>();

  const originalAddEventListener = BackHandler.addEventListener.bind(BackHandler);
  (BackHandler as any).addEventListener = function (eventName: any, handler: any) {
    const subscription = originalAddEventListener(eventName, handler);
    if (handler && subscription) {
      handlerSubscriptions.set(handler, subscription);
    }
    return subscription;
  };

  (BackHandler as any).removeEventListener = function (_eventName: string, handler: any) {
    if (handler && handlerSubscriptions.has(handler)) {
      const subscription = handlerSubscriptions.get(handler);
      subscription?.remove();
      handlerSubscriptions.delete(handler);
    }
  };
}
