import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Native tactile haptic feedback using expo-haptics (Taptic Engine on iOS,
 * native HapticFeedback / Vibrator on Android) with a stronger Vibration fallback.
 */
export function triggerHaptic(type: 'tap' | 'success' | 'warning' = 'tap') {
  try {
    if (Platform.OS === 'web') return;
    if (type === 'success') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
        Vibration.vibrate(Platform.OS === 'android' ? [0, 35, 50, 45] : 30);
      });
    } else if (type === 'warning') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {
        Vibration.vibrate(Platform.OS === 'android' ? [0, 40, 40, 40] : 35);
      });
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
        Vibration.vibrate(25);
      });
    }
  } catch {
    // Ignore on unsupported simulators
  }
}
