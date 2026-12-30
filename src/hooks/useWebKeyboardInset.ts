// Web only: the browser's soft keyboard isn't a native Keyboard event, so read how much
// the visual viewport shrank and lift a bottom sheet by that much. Native stays at 0
// (iOS and Android lift with KeyboardAvoidingView or resize the window).
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export function useWebKeyboardInset(active: boolean): number {
    const [inset, setInset] = useState(0);
    useEffect(() => {
        if (!active || Platform.OS !== 'web') return;
        const vv = typeof window !== 'undefined' ? (window as any).visualViewport : null;
        if (!vv) return;
        const onChange = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
        vv.addEventListener('resize', onChange);
        vv.addEventListener('scroll', onChange);
        onChange();
        return () => {
            vv.removeEventListener('resize', onChange);
            vv.removeEventListener('scroll', onChange);
        };
    }, [active]);
    return inset;
}
