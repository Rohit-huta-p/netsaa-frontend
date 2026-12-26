// src/components/talent/TalentSkeleton.tsx
//
// Loading skeleton for the Find-talent directory. Shimmer cards that mirror the
// PersonCard anatomy — avatar · name/meta lines · Connect pill — inside the same
// bordered #1C1C23 tile, so the list doesn't jump when real cards arrive. A
// single Reanimated pulse drives every block's opacity (UI thread). A·Minimal;
// mirrors src/components/search/board/SearchSkeleton.tsx.

import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withRepeat,
    withTiming,
    Easing,
    useReducedMotion,
} from 'react-native-reanimated';

// A·Minimal tokens (same family as PersonCard)
const C = {
    tile: '#1C1C23',
    hair: 'rgba(255,255,255,0.06)',
    block: '#2A2A33',
};

/** Shimmer placeholder cards shown while the directory query is in flight. */
export function TalentSkeleton({ count = 6 }: { count?: number }) {
    const reduced = useReducedMotion();
    // Steady, visible opacity when reduced motion is on; a gentle breathing
    // pulse otherwise. One shared value drives every block.
    const pulse = useSharedValue(reduced ? 0.7 : 0.5);

    useEffect(() => {
        if (reduced) return;
        pulse.value = withRepeat(
            withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) }),
            -1,
            true,
        );
    }, [pulse, reduced]);

    const shimmer = useAnimatedStyle(() => ({ opacity: pulse.value }));

    return (
        <View style={{ paddingTop: 2 }} accessibilityLabel="loading-talent">
            {Array.from({ length: count }).map((_, i) => (
                <View key={i} style={s.card}>
                    <Animated.View style={[s.avatar, shimmer]} />
                    <View style={s.lines}>
                        <Animated.View style={[s.block, s.lineA, shimmer]} />
                        <Animated.View style={[s.block, s.lineB, shimmer]} />
                    </View>
                    <Animated.View style={[s.connect, shimmer]} />
                </View>
            ))}
        </View>
    );
}

const s = StyleSheet.create({
    // matches PersonCard's tile exactly (gap/padding/radius/border) → no layout jump
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        backgroundColor: C.tile,
        borderWidth: 1,
        borderColor: C.hair,
        borderRadius: 14,
        padding: 11,
        marginBottom: 10,
    },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.block },
    lines: { flex: 1 },
    block: { backgroundColor: C.block, borderRadius: 7 },
    lineA: { height: 13, width: '55%', marginBottom: 9 }, // name line
    lineB: { height: 11, width: '38%' }, // role pill + meta line
    connect: { width: 82, height: 30, borderRadius: 9, backgroundColor: C.block }, // Connect pill
});

export default TalentSkeleton;
