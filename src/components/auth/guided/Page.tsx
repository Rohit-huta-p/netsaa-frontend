// The words of the sheet's questions sit side by side: the current one in place, earlier ones
// waiting to the left, later ones to the right. So next slides the old words out left and the
// new ones in from the right, and back does the reverse. Inputs are never put in here.
import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, type ViewProps } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

/** Where a question rests: before the current one (-1), showing (0) or after it (1). */
export type Side = -1 | 0 | 1;

const EASE = Easing.bezier(0.32, 0.72, 0, 1);

export function Page({ side, children, ...view }: ViewProps & { side: Side }) {
    const reduced = useReducedMotion();
    const { width } = useWindowDimensions();
    // The sheet's width (480 at most). With reduced motion it only fades, in place.
    const travel = reduced ? 0 : Math.min(width, 480);
    const place = useSharedValue<number>(side);
    useEffect(() => { place.set(withTiming(side, { duration: 340, easing: EASE })); }, [side, place]);
    const slide = useAnimatedStyle(() => ({
        opacity: 1 - place.get() * place.get(),
        transform: [{ translateX: place.get() * travel }],
    }));
    return (
        <Animated.View {...view} style={[side ? styles.parked : styles.current, slide]} aria-hidden={side !== 0} collapsable={false}>
            {children}
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    current: { flexShrink: 1 },
    parked: { position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none' },
});
