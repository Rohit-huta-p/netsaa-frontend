import React, { useState, useRef } from "react";
import {
    View,
    StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { GigFormHandle } from "@/components/create/GigFormTypes";
import { useAuthStore } from "@/stores/authStore";
import GigFormV2 from "@/components/create/GigFormV2";
// v4 "one form for every event" composer (the only event composer).
import ComposerV4 from "@/components/events/composer/v4/ComposerV4";
import { useStepBackGuard } from "@/hooks/useStepBackGuard";

export default function CreateListing() {
    const router = useRouter();
    const { gigId, initialTab } = useLocalSearchParams();
    const gigIdValue = Array.isArray(gigId) ? gigId[0] : gigId;
    // Three-role wall: artists apply to gigs, they don't post them. Events stay open to all roles.
    const role = useAuthStore((s) => s.role);
    const canPostGigs = role !== 'artist';
    const initialTabValue = !canPostGigs ? 'event' : (Array.isArray(initialTab) ? initialTab[0] : initialTab) === 'event' ? 'event' : 'gig';
    // Tab is fixed on entry (via initialTab / role) — no in-page switcher.
    const [activeTab] = useState<"gig" | "event">(initialTabValue);

    const gigFormRef = useRef<GigFormHandle>(null);

    // Keep activeTab in a ref so handleBack (read via onBackRef inside the hook)
    // always sees the latest tab without needing useCallback deps.
    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;

    const handlePublish = (data: any) => {
        console.log(`Publishing ${activeTab}:`, data);
        router.replace("/dashboard");
    };

    const handleCancel = () => {
        if (gigId) {
            if (router.canGoBack()) {
                router.back();
            } else {
                router.replace(`/gigs/${gigIdValue}`);
            }
        } else {
            if (router.canGoBack()) {
                router.back();
            } else {
                router.replace("/dashboard");
            }
        }
    };

    /**
     * Central back handler — called by ALL back sources via useStepBackGuard.
     *
     * NOT wrapped in useCallback: the hook always reads it through onBackRef,
     * so every call to onBackRef.current() gets this fully-fresh function that
     * reads activeTabRef and the latest ref.current from each form.
     *
     * Returns true  → handled (prev step or modal shown), block navigation.
     * Returns false → allow exit.
     */
    const handleBack = (): boolean => {
        if (activeTabRef.current === 'gig' && gigFormRef.current) {
            return gigFormRef.current.handleBack();
        }
        // Event tab now navigates away to /events/compose; no inline step to intercept
        return false;
    };

    // Single hook call — covers Android (BackHandler via useFocusEffect),
    // iOS (navigation.beforeRemove + preventDefault), and Web (popstate).
    useStepBackGuard(handleBack);

    return (
        <SafeAreaView style={styles.container}>
            {/* Content */}
            <View style={styles.content}>
                {activeTab === "gig" ? (
                    <GigFormV2
                        ref={gigFormRef}
                        onPublish={handlePublish}
                        onCancel={handleCancel}
                        gigId={gigIdValue}
                    />
                ) : (
                    /* Event tab — "one form for every event" composer */
                    <ComposerV4 />
                )}
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        // Both the gig create flow and the event composer are the A·Minimal #121216 surface.
        backgroundColor: "#121216",
    },
    content: {
        flex: 1,
    },
});
