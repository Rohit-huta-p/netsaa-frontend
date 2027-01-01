/**
 * EditFocusGlow — the focus affordance for inline-edited fields on the event
 * "Edit in Preview" surface. A soft orange ring that breathes 20% → 80% opacity
 * while its field is being edited, replacing the old static underline. The caller
 * passes `visible` for the ONE field currently focused, so the host always sees the
 * single field they're in (tapping another field moves the glow there).
 *
 * Locked design — chosen 2026-11-30 from the mockup "V1 · Soft Bloom", blur 2 /
 * reach 1. These are the spec, not tunables: keep them here as the one source of
 * truth. On iOS the shadow gives the soft bloom; on Android (no shadow blur) the
 * thin ring reads crisp, which at blur 2 is already nearly the same.
 */
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';

export const EDIT_GLOW = {
  color: '#FF6B35', // accent orange
  blur: 2, // iOS shadow radius — the "soft" of the ring (px)
  reach: 1, // how far the ring sits outside the field (px)
  border: 1.5, // ring thickness (px)
  radius: 10, // corner radius (px)
  minOpacity: 0.2, // breathe floor (20%)
  maxOpacity: 0.8, // breathe ceiling (80%)
  halfPeriodMs: 1400, // 20 → 80 takes this long; a full breathe ≈ 2.8s
} as const;

interface Props {
  /** True only while this field is the one being edited. */
  visible: boolean;
  /** Override the corner radius to sit nicely around a given field. */
  radius?: number;
}

export default function EditFocusGlow({ visible, radius = EDIT_GLOW.radius }: Props) {
  // EDIT_GLOW is `as const`, so widen to number: the value animates minOpacity ↔ maxOpacity and resets to 0.
  const opacity = useSharedValue<number>(EDIT_GLOW.minOpacity);

  useEffect(() => {
    if (visible) {
      opacity.value = EDIT_GLOW.minOpacity;
      opacity.value = withRepeat(
        withTiming(EDIT_GLOW.maxOpacity, {
          duration: EDIT_GLOW.halfPeriodMs,
          easing: Easing.inOut(Easing.ease),
        }),
        -1, // forever
        true, // reverse each cycle → a smooth 20 ↔ 80 breathe, never a throb
      );
    } else {
      cancelAnimation(opacity);
      opacity.value = 0;
    }
    return () => cancelAnimation(opacity);
  }, [visible, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!visible) return null;
  return <Animated.View testID="edit-focus-glow" pointerEvents="none" style={[styles.ring, { borderRadius: radius }, animatedStyle]} />;
}

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    top: -EDIT_GLOW.reach,
    left: -EDIT_GLOW.reach,
    right: -EDIT_GLOW.reach,
    bottom: -EDIT_GLOW.reach,
    borderWidth: EDIT_GLOW.border,
    borderColor: EDIT_GLOW.color,
    // iOS soft bloom (Android shows the crisp thin ring — faithful at blur 2):
    shadowColor: EDIT_GLOW.color,
    shadowOpacity: 0.9,
    shadowRadius: EDIT_GLOW.blur,
    shadowOffset: { width: 0, height: 0 },
  },
});
