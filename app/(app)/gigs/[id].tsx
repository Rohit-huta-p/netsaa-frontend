import React from 'react';
import { View, ActivityIndicator, Text, Dimensions, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { LoadingAnimation } from '@/components/ui/LoadingAnimation';
import { GigDetails } from '../../../src/components/gigs/GigDetails';
import { LinearGradient } from 'expo-linear-gradient';
import { useGig } from '@/hooks/useGigs';
import useAuthStore from '@/stores/authStore';
import { Sparkles } from 'lucide-react-native';
import { HirerGigHub } from '@/features/hirer-hub/HirerGigHub';


export default function GigDetailsPage() {
    const { width, height } = useWindowDimensions();
    const params = useLocalSearchParams<{ id?: string; resumeDraftId?: string; tab?: string; commentId?: string }>();
    const { id, resumeDraftId, tab, commentId } = params;
    const gigId = Array.isArray(id) ? id[0] : id;
    // When navigating from DraftsSection (Plan 2, Task 17) we receive a
    // ?resumeDraftId=<id> query param. The GigDetails child reads this and
    // auto-opens GigApplyModal prefilled from draftService. Normalize array
    // values (expo-router can return string | string[]) before passing down.
    const resumeDraftIdNormalized = Array.isArray(resumeDraftId)
        ? resumeDraftId[0]
        : resumeDraftId;
    // Plan 3, Task 14 — ApplicantsInbox row taps route here with
    // ?tab=applicants to preselect the applications tab on the gig detail
    // page for organizers. Same array→string normalization pattern.
    // Comment notifications (gig.comment.received / .reply) arrive as
    // ?tab=discussion&commentId=<id>: both views open on Discussion and scroll to
    // + highlight that comment (the owner's HirerGigHub as well as GigDetails).
    const tabNormalized = Array.isArray(tab) ? tab[0] : tab;
    const commentIdNormalized = Array.isArray(commentId) ? commentId[0] : commentId;
    const { data: gig, isLoading, error } = useGig(gigId || '');
    const user = useAuthStore((state) => state.user);
    const isOrganizer = user?.role === 'organizer';
    if (isLoading) {
        return (
            <View className="flex-1 bg-black justify-center items-center">
                {/* Spotlight while loading */}
                <View
                    style={{
                        position: 'absolute',
                        top: 0,
                        width: width,
                        left: '50%',
                        marginLeft: width * 1.5,
                        height: height * 1.5,
                    }}
                >
                    <LinearGradient
                        colors={['rgba(59,130,246,0.15)', 'transparent']}
                        locations={[0, 1]}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={{ width: '100%', height: '100%' }}
                    />
                </View>
                <View className="items-center z-10">
                    <LoadingAnimation
                        source="https://lottie.host/a9975e00-d157-4513-b40f-77f83c2039be/fJeNBIUK06.lottie"
                        width={200}
                        height={200}
                    />
                    <Text className="text-zinc-500 font-medium text-sm">Loading opportunity...</Text>
                </View>
            </View>
        );
    }

    if (error || !gig) {
        return (
            <View className="flex-1 bg-black justify-center items-center px-8">
                <View className="w-20 h-20 rounded-full items-center justify-center mb-4 bg-red-500/10 border border-red-500/20">
                    <Sparkles size={32} color="#EF4444" />
                </View>
                <Text className="text-white font-black text-2xl text-center mb-2 tracking-tight">Oops!</Text>
                <Text className="text-zinc-400 text-center font-light">
                    This gig may have been filled or removed. Check back for new opportunities!
                </Text>
            </View>
        );
    }

    // Hub branch — owners get the project hub.
    if (gig && user) {
        const organizerId = typeof gig.organizerId === 'object' ? gig.organizerId?._id : gig.organizerId;
        const isOwner = !!user._id && !!organizerId && String(user._id) === String(organizerId);
        if (isOwner) {
            return <HirerGigHub gigId={gigId!} tab={tabNormalized} commentId={commentIdNormalized} />;
        }
    }

    // Determine if the current user is the organizer of this gig
    const isOwner = user?._id === gig.organizerId;

    return (
        <View className="flex-1 bg-black relative">
            <Stack.Screen
                options={{
                    headerShown: false,
                    presentation: 'card',
                    title: isOwner ? 'Manage Gig' : 'Gig Details',
                    headerStyle: { backgroundColor: '#000000' },
                    headerTintColor: '#fff',
                    headerBackTitle: '',
                    contentStyle: { backgroundColor: '#000000' },
                }}
            />

            {/* Spotlight Effect */}

            <View
                style={{
                    position: 'absolute',
                    top: 0,
                    width: width,
                    left: 0,
                    overflow: 'hidden',
                    height: height * 0.98,
                    pointerEvents: 'none',
                }}
            >
                <LinearGradient

                    colors={isOrganizer ? ['rgba(255, 107, 53, 0.15)', 'rgba(0,0,0,0.8)', '#000000'] : ['transparent', 'rgba(0,0,0,0.3)', '#000000']}
                    locations={[0, 0.55, 1]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={{
                        width: '100%',
                        height: '100%',
                        // borderBottomLeftRadius: width * 0.9,
                        // borderBottomRightRadius: width * 0.9,
                    }}
                />
            </View>

            {/* Main Content */}
            <View className="flex-1 relative z-10">
                <GigDetails gig={gig} resumeDraftId={resumeDraftIdNormalized} tab={tabNormalized} commentId={commentIdNormalized} />
            </View>
        </View>
    );
}