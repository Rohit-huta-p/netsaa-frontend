import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, Animated, Dimensions, KeyboardAvoidingView, Platform, ActivityIndicator, Image, Alert, type LayoutChangeEvent, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { Pressable } from '@/components/ui/Pressable';
import {
    X, Check, ShieldCheck, Plus, Minus, Search, ChevronDown, ChevronUp, Trash2, Play,
    Video as VideoIcon, Sparkles, User as UserIcon, FileText,
    Briefcase, Image as ImageIcon, Link2, Building2, CreditCard,
    Zap, MapPin, Edit3, Instagram, Youtube, Music, Headphones,
    Users, Home, Landmark, Tag,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { CL_ORG_TYPES, normalizeOrgType } from '@/constants/orgTypes';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { uploadMediaFlow, uploadVideoFlow, validateMediaFile, isLargeFile } from "@/utils/upload";
import { useProfileUiStore, SectionId } from '@/stores/profileUiStore';
import { useAuthStore } from '@/stores/authStore';
import authService from '@/services/authService';
import gigService from '@/services/gigService';
import mediaService from '@/services/mediaService';
import { ProfileData, ExperienceEntry, ProfileVideoReel } from '@/components/profile/types';
import { AITextInput } from '@/components/ui/AITextInput';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import RichTextInput from '@/components/inputs/RichTextInput';
import { usePickAndCrop } from '@/hooks/usePickAndCrop';
import MediaCropper from '@/components/media/MediaCropper';
import { Field, Input, MiniField, P } from './edit/EditModalPrimitives';
import { EditModalToast, type ToastState } from './edit/EditModalToast';
import { EditModalTabBar } from './edit/EditModalTabBar';
import { ARTIST_TYPES } from '@/constants/registration';
import { INDIAN_STATES } from '@/constants/indianStates';
import { citiesForState } from '@/constants/indianCities';

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get('window');

// Lazy so the editor (and its test env) don't eagerly pull in expo-video; the
// Mux player module only loads when a reel is actually opened in the lightbox.
const LazyVideoPlayer = React.lazy(() => import('@/components/media/NetsaVideoPlayer'));

const SKILL_OPTIONS = [
    'Contemporary', 'Kathak', 'Hip Hop', 'Jazz', 'Classical',
    'Folk', 'Ballet', 'Salsa', 'Storytelling', 'Choreography',
    'Beatboxing', 'Freestyle', 'Improv', 'Voice Acting', 'Emceeing',
];
// Languages an artist performs in. Bounded, familiar set → inline toggle pills
// (no search sheet). Covers India's main performance languages.
const LANGUAGE_OPTIONS = [
    'Hindi', 'English', 'Marathi', 'Tamil', 'Telugu', 'Kannada',
    'Malayalam', 'Bengali', 'Gujarati', 'Punjabi', 'Urdu', 'Sanskrit',
];
const SKIN_TONES = [
    { label: 'Fair', hex: '#fcd9b8' }, { label: 'Light', hex: '#f0cbb0' },
    { label: 'Medium', hex: '#dcb084' }, { label: 'Olive', hex: '#c29367' },
    { label: 'Tan', hex: '#a57245' }, { label: 'Brown', hex: '#7b4b2a' },
    { label: 'Dark', hex: '#4b2a1a' },
];
const HEIGHT_OPTIONS = Array.from({ length: 37 }, (_, i) => {
    const feet = Math.floor(i / 12) + 4; const inches = i % 12;
    return `${feet}'${inches}"`;
});

// ── Tab definitions ──
type TabKey = 'verify' | 'header' | 'about' | 'identity' | 'experience' | 'media' | 'socials' | 'organization' | 'billing';
interface TabDef {
    key: TabKey;
    label: string;
    icon: any;
    color: string;
    gradient: [string, string];
    optional?: boolean;
    checkComplete: (d: ProfileData) => boolean;
}

const TABS: TabDef[] = [
    // Leftmost tab. TABS is module-scope (no live authStore access), so
    // checkComplete here is a static placeholder — the real "email verified"
    // read happens at the EditModalTabBar call site below via the component's
    // `emailVerified` state, which overrides this for the 'verify' key.
    { key: 'verify', label: 'Verify', icon: ShieldCheck, color: P.orange, gradient: [P.orange, P.orange],
        checkComplete: () => false },
    { key: 'header', label: 'Basic', icon: UserIcon, color: P.orange, gradient: [P.orange, P.orange],
        checkComplete: (d) => !!(d.fullName && d.location && d.artistType) },
    { key: 'about', label: 'Bio', icon: FileText, color: P.orange, gradient: [P.orange, '#D97706'],
        checkComplete: (d) => !!(d.bio && d.bio.length >= 50) },
    { key: 'identity', label: 'Skills', icon: Zap, color: P.orange, gradient: [P.orange, P.orange],
        checkComplete: (d) => d.skills.length >= 1 },
    { key: 'experience', label: 'Experience', icon: Briefcase, color: P.orange, gradient: [P.orange, '#0891B2'],
        checkComplete: (d) => d.experience.length >= 1 },
    { key: 'media', label: 'Media', icon: ImageIcon, color: P.green, gradient: [P.green, '#059669'],
        checkComplete: (d) => !!(d.profileImageUrl || (d.galleryUrls && d.galleryUrls.filter(Boolean).length >= 1)) },
    { key: 'socials', label: 'Social', icon: Link2, color: '#E040A0', gradient: ['#E040A0', P.orange],
        checkComplete: (d) => !!(d.instagramHandle || d.youtubeUrl) },
    { key: 'organization', label: 'Org', icon: Building2, color: P.orange, gradient: [P.orange, '#0891B2'],
        optional: true, checkComplete: (d) => !!(d.organizationName) },
    { key: 'billing', label: 'Billing', icon: CreditCard, color: P.orange, gradient: [P.orange, P.orange],
        optional: true, checkComplete: () => false },
];

const SECTION_TO_TAB: Record<string, TabKey> = {
    verify: 'verify', header: 'header', basic: 'about', about: 'about', identity: 'identity',
    experience: 'experience', media: 'media', socials: 'socials',
    organization: 'organization', contact: 'organization',
};

// Register-language section headers (editorial DM-Serif titles, kept distinct
// from the short tab labels above so text selectors still resolve to the pills).
const SECTION_META: Record<TabKey, { eyebrow: string; title: string; sub?: string }> = {
    verify: { eyebrow: 'VERIFY', title: 'Get the blue tick', sub: 'Verified artists rank higher in search.' },
    header: { eyebrow: 'BASIC', title: 'The basics', sub: 'Photo, name, type and where you’re based.' },
    about: { eyebrow: 'BIO', title: 'About you', sub: 'Your story, in your words.' },
    identity: { eyebrow: 'SKILLS', title: 'Your skills', sub: 'What you’re known for — hirers filter by these.' },
    experience: { eyebrow: 'EXPERIENCE', title: 'Your experience', sub: 'Credits that build trust.' },
    media: { eyebrow: 'MEDIA', title: 'Show your art', sub: 'Your portfolio is how hirers find you.' },
    socials: { eyebrow: 'SOCIAL', title: 'Find me on', sub: 'Where else people can follow you.' },
    organization: { eyebrow: 'ORG', title: 'Your organization', sub: 'For posting gigs as a company.' },
    billing: { eyebrow: 'BILLING', title: 'Billing details', sub: 'Only if you invoice as a business.' },
};

type Props = { profileData: ProfileData };

// ══════════════════════════════════════════
//  BOTTOM-SHEET PICKERS (Height + Skill)
// ══════════════════════════════════════════
function HeightPickerSheet({
    visible, value, onSelect, onClose,
}: {
    visible: boolean;
    value: string;
    onSelect: (v: string) => void;
    onClose: () => void;
}) {
    const [search, setSearch] = useState('');
    const filtered = HEIGHT_OPTIONS.filter(h => h.includes(search));
    if (!visible) return null;
    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
                <Pressable onPress={() => {}} style={{ backgroundColor: P.surfaceLight, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 12, paddingBottom: 28, maxHeight: '60%' }}>
                    <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginBottom: 12 }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: P.border, paddingHorizontal: 16, paddingVertical: 10 }}>
                        <Search size={14} color={P.textSecondary} />
                        <TextInput
                            value={search}
                            onChangeText={setSearch}
                            placeholder="Search height"
                            placeholderTextColor={P.textMuted}
                            style={{ flex: 1, marginLeft: 8, color: P.textPrimary, fontFamily: 'Outfit-Regular', fontSize: 14 }}
                            autoFocus
                        />
                    </View>
                    <ScrollView keyboardShouldPersistTaps="handled">
                        {filtered.map(opt => (
                            <TouchableOpacity
                                key={opt}
                                onPress={() => { onSelect(opt); onClose(); }}
                                style={{ paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.border }}>
                                <Text style={{ color: value === opt ? P.orange : P.textPrimary, fontFamily: value === opt ? 'Outfit-Bold' : 'Outfit-Regular', fontSize: 14 }}>
                                    {opt}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

// Generic searchable bottom-sheet picker (artist type / state / city). With
// `allowCustom`, a non-matching search term can be used as the value.
function OptionPickerSheet({
    visible, title, options, value, onSelect, onClose, allowCustom,
}: {
    visible: boolean; title: string; options: string[]; value: string;
    onSelect: (v: string) => void; onClose: () => void; allowCustom?: boolean;
}) {
    const [search, setSearch] = useState('');
    useEffect(() => { if (visible) setSearch(''); }, [visible]);
    if (!visible) return null;
    const q = search.trim();
    const filtered = q ? options.filter(o => o.toLowerCase().includes(q.toLowerCase())) : options;
    const exact = options.some(o => o.toLowerCase() === q.toLowerCase());
    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
                <Pressable onPress={() => {}} style={{ backgroundColor: P.surfaceLight, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 12, paddingBottom: 28, maxHeight: '70%' }}>
                    <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginBottom: 10 }} />
                    <Text style={{ fontFamily: 'DMSerifDisplay_400Regular', fontSize: 18, color: P.textPrimary, textAlign: 'center', marginBottom: 10 }}>{title}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: P.border, borderBottomWidth: 1, borderBottomColor: P.border, paddingHorizontal: 16, paddingVertical: 10 }}>
                        <Search size={14} color={P.textSecondary} />
                        <TextInput value={search} onChangeText={setSearch} placeholder={`Search ${title.toLowerCase()}`} placeholderTextColor={P.textMuted} style={{ flex: 1, marginLeft: 8, color: P.textPrimary, fontFamily: 'Outfit-Regular', fontSize: 14 }} autoFocus />
                    </View>
                    <ScrollView keyboardShouldPersistTaps="handled">
                        {allowCustom && q.length > 0 && !exact && (
                            <TouchableOpacity onPress={() => onSelect(q)} style={{ paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.border, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Plus size={15} color={P.orange} />
                                <Text style={{ color: P.orange, fontFamily: 'Outfit-Bold', fontSize: 14 }}>Use “{q}”</Text>
                            </TouchableOpacity>
                        )}
                        {filtered.map(opt => (
                            <TouchableOpacity key={opt} onPress={() => onSelect(opt)} style={{ paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Text style={{ color: value === opt ? P.orange : P.textPrimary, fontFamily: value === opt ? 'Outfit-Bold' : 'Outfit-Regular', fontSize: 14 }}>{opt}</Text>
                                {value === opt ? <Check size={16} color={P.orange} /> : null}
                            </TouchableOpacity>
                        ))}
                        {filtered.length === 0 && !allowCustom ? (
                            <Text style={{ color: P.textMuted, fontFamily: 'Outfit-Regular', fontSize: 13, textAlign: 'center', paddingVertical: 20 }}>No matches</Text>
                        ) : null}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

// Dropdown trigger styled like the modal's text inputs.
function DropdownButton({ value, placeholder, onPress }: { value: string; placeholder: string; onPress: () => void }) {
    return (
        <TouchableOpacity onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: `${P.surface}cc`, borderWidth: 1, borderColor: P.border, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 }}>
            <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 14, color: value ? P.textInput : P.textMuted }} numberOfLines={1}>{value || placeholder}</Text>
            <ChevronDown size={16} color={P.textSecondary} />
        </TouchableOpacity>
    );
}

function SkillSearchSheet({
    visible, selected, onToggle, onClose,
}: {
    visible: boolean;
    selected: string[];
    onToggle: (skill: string) => void;
    onClose: () => void;
}) {
    const [search, setSearch] = useState('');
    if (!visible) return null;
    const filtered = SKILL_OPTIONS.filter(s => s.toLowerCase().includes(search.toLowerCase()) && !selected.includes(s));
    const exactMatch = SKILL_OPTIONS.find(s => s.toLowerCase() === search.toLowerCase());
    const trimmed = search.trim();
    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
                <Pressable onPress={() => {}} style={{ backgroundColor: P.surfaceLight, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 12, paddingBottom: 28, maxHeight: '60%' }}>
                    <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginBottom: 12 }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: P.border, paddingHorizontal: 16, paddingVertical: 10 }}>
                        <Search size={14} color={P.orange} />
                        <TextInput
                            value={search}
                            onChangeText={setSearch}
                            placeholder="Search or add skill"
                            placeholderTextColor={P.textMuted}
                            style={{ flex: 1, marginLeft: 8, color: P.textPrimary, fontFamily: 'Outfit-Regular', fontSize: 14 }}
                            autoFocus
                        />
                    </View>
                    <ScrollView keyboardShouldPersistTaps="handled">
                        {!exactMatch && trimmed.length > 0 && (
                            <TouchableOpacity
                                onPress={() => { onToggle(trimmed); onClose(); }}
                                style={{ paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.border, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Plus size={14} color={P.orange} />
                                <Text style={{ color: P.orange, fontFamily: 'Outfit-Bold', fontSize: 12, textTransform: 'uppercase' }}>
                                    Add "{trimmed}"
                                </Text>
                            </TouchableOpacity>
                        )}
                        {filtered.map(skill => (
                            <TouchableOpacity
                                key={skill}
                                onPress={() => { onToggle(skill); onClose(); }}
                                style={{ paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.border }}>
                                <Text style={{ color: P.textPrimary, fontFamily: 'Outfit-SemiBold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                    {skill}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

// ══════════════════════════════════════════
//  MAIN COMPONENT
// ══════════════════════════════════════════
export const ProfileEditModal: React.FC<Props> = ({ profileData }) => {
    const { activeSheet, closeSheet, highlightMissing } = useProfileUiStore();
    const { user, setAuth, accessToken } = useAuthStore();
    const { pickAndCrop, cropperProps } = usePickAndCrop();
    const confirm = useConfirm();
    const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
    const section = activeSheet;
    const isVisible = !!section;
    const initialTab = section ? (SECTION_TO_TAB[section] || 'header') : 'header';
    const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

    // ── Scroll-spy: every section is stacked in one scroll; the tab bar tracks
    //    the active section and tapping a tab scrolls to it. Mirrors the proven
    //    pattern in CreativeLeadCompanyEdit.tsx (plain ScrollView + JS onScroll).
    const scrollRef = useRef<ScrollView>(null);
    const sectionY = useRef<Record<string, number>>({});
    const didDeepScroll = useRef(false);

    const goTo = (k: TabKey) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setActiveTab(k);
        const y = sectionY.current[k];
        if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 4), animated: true });
    };
    const onSectionLayout = (k: TabKey) => (e: LayoutChangeEvent) => {
        sectionY.current[k] = e.nativeEvent.layout.y;
        // Deep-link: once the requested section is measured, scroll to it.
        if (!didDeepScroll.current && section && (SECTION_TO_TAB[section] || 'header') === k) {
            didDeepScroll.current = true;
            requestAnimationFrame(() => goTo(k));
        }
    };
    const onBodyScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const y = e.nativeEvent.contentOffset.y + 28;
        let current: TabKey = visibleTabs[0]?.key ?? 'header';
        for (const t of visibleTabs) {
            const sy = sectionY.current[t.key];
            if (sy != null && sy <= y) current = t.key;
        }
        if (current !== activeTab) setActiveTab(current);
    };

    const [isSaving, setIsSaving] = useState(false);
    const [justSaved, setJustSaved] = useState(false);
    const [expandedEntries, setExpandedEntries] = useState<Set<number>>(new Set());

    // ── Form State (all 49 hooks — unchanged) ──
    const [displayName, setDisplayName] = useState('');
    const [headline, setHeadline] = useState('');
    const [artistType, setArtistType] = useState('');
    const [location, setLocation] = useState('');
    const [availability, setAvailability] = useState<'' | 'available' | 'busy' | 'tentative'>('');
    const [orgName, setOrgName] = useState('');
    const [bio, setBio] = useState('');
    const [bioRephrasing, setBioRephrasing] = useState(false);
    const [age, setAge] = useState('');
    const [height, setHeight] = useState('');
    const [showHeightDropdown, setShowHeightDropdown] = useState(false);
    const [showArtistPicker, setShowArtistPicker] = useState(false);
    const [showStatePicker, setShowStatePicker] = useState(false);
    const [showCityPicker, setShowCityPicker] = useState(false);
    const [locState, setLocState] = useState('');
    const [locCity, setLocCity] = useState('');
    const [skinTone, setSkinTone] = useState('');
    const [skinToneHex, setSkinToneHex] = useState('');
    const [skills, setSkills] = useState<string[]>([]);
    const [languages, setLanguages] = useState<string[]>([]);
    const [showSkillDropdown, setShowSkillDropdown] = useState(false);
    const [socials, setSocials] = useState({ instagramHandle: '', youtubeUrl: '', spotifyUrl: '', soundcloudUrl: '' });
    const [orgType, setOrgType] = useState('');
    const [orgWebsite, setOrgWebsite] = useState('');
    const [legalBusinessName, setLegalBusinessName] = useState('');
    const [gstNumber, setGstNumber] = useState('');
    const [billingAddress, setBillingAddress] = useState('');
    const [billingState, setBillingState] = useState('');
    const [pincode, setPincode] = useState('');
    const [country, setCountry] = useState('');
    const [profileImageUrl, setProfileImageUrl] = useState('');
    const [galleryUrls, setGalleryUrls] = useState<string[]>(['', '', '', '', '']);
    const [videoReels, setVideoReels] = useState<ProfileVideoReel[]>([]);
    const [uploadingState, setUploadingState] = useState<any>({});
    const [experience, setExperience] = useState<ExperienceEntry[]>([]);
    // Tap-to-view/play lightbox for a gallery photo or a ready reel (view only).
    const [viewer, setViewer] = useState<{ type: 'photo' | 'video'; url?: string; playbackId?: string; poster?: string } | null>(null);

    const [dirtyTabs, setDirtyTabs] = useState<Set<TabKey>>(new Set());
    const [discardPromptVisible, setDiscardPromptVisible] = useState(false);
    const [toast, setToast] = useState<ToastState>(null);
    const markDirty = (tab: TabKey) => setDirtyTabs(prev => {
        if (prev.has(tab)) return prev;
        const next = new Set(prev);
        next.add(tab);
        return next;
    });

    // ── Verify tab state (email add → 6-digit code → verified) ──
    const [verifyEmail, setVerifyEmail] = useState('');
    const [verifyStage, setVerifyStage] = useState<'idle' | 'code'>('idle');
    const [verifyCode, setVerifyCode] = useState('');
    const [verifyBusy, setVerifyBusy] = useState(false);
    const emailVerified = !!(user as any)?.emailVerifiedAt;

    // Artists don't have an organization or billing — hide those tabs for them.
    const visibleTabs = user?.role === 'artist'
        ? TABS.filter(t => t.key !== 'organization' && t.key !== 'billing')
        : TABS;

    // ── Reset form (unchanged) ──
    useEffect(() => {
        if (!isVisible) return;
        const tab = section ? (SECTION_TO_TAB[section] || 'header') : 'header';
        setActiveTab(tab); setJustSaved(false); setExpandedEntries(new Set()); setDirtyTabs(new Set());
        setDiscardPromptVisible(false);
        // Scroll-spy: clear measured offsets + deep-link guard; onSectionLayout
        // will scroll to the requested section once it has been measured.
        didDeepScroll.current = false;
        sectionY.current = {};
        setDisplayName(profileData.fullName || ''); setHeadline(profileData.headline || '');
        setArtistType(profileData.artistType || ''); setLocation(profileData.location || '');
        { const lp = (profileData.location || '').split(',').map(s => s.trim()); setLocCity(lp[0] || ''); setLocState(lp[1] || ''); }
        setShowArtistPicker(false); setShowStatePicker(false); setShowCityPicker(false);
        setAvailability((profileData.availability as any) || '');
        setOrgName(profileData.organizationName || ''); setBio(profileData.bio || '');
        setAge(profileData.age || ''); setHeight(profileData.height || '');
        setShowHeightDropdown(false);
        setSkinTone(profileData.skinTone || ''); setSkinToneHex(profileData.skinToneHex || '');
        setSkills(profileData.skills || []); setShowSkillDropdown(false);
        setLanguages(profileData.languages || []);
        setSocials({ instagramHandle: profileData.instagramHandle || '', youtubeUrl: profileData.youtubeUrl || '', spotifyUrl: profileData.spotifyUrl || '', soundcloudUrl: profileData.soundcloudUrl || '' });
        // A client's 'agency' drives their account, so keep it as stored.
        const storedOrgType = profileData.organizerTypeCategory;
        setOrgType(user?.role === 'client' && storedOrgType === 'agency' ? storedOrgType : normalizeOrgType(storedOrgType) || 'individual');
        setOrgWebsite(profileData.organizationWebsite || '');
        setProfileImageUrl(profileData.profileImageUrl || '');
        setGalleryUrls([...(profileData.galleryUrls || []), '', '', '', '', ''].slice(0, 5));
        setVideoReels((profileData.videoReels || []).slice(0, 3));
        setUploadingState({});
        setExperience(profileData.experience ? JSON.parse(JSON.stringify(profileData.experience)) : []);
        // @ts-ignore
        setLegalBusinessName(profileData.billingDetails?.legalBusinessName || '');
        // @ts-ignore
        setGstNumber(profileData.billingDetails?.gstNumber || '');
        // @ts-ignore
        setBillingAddress(profileData.billingDetails?.billingAddress || '');
        // @ts-ignore
        setBillingState(profileData.billingDetails?.state || '');
        // @ts-ignore
        setPincode(profileData.billingDetails?.pincode || '');
        // @ts-ignore
        setCountry(profileData.billingDetails?.country || '');
    }, [isVisible, section]);

    // ── Animation (unchanged) ──
    useEffect(() => {
        if (isVisible) { Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 180 }).start(); }
        else { slideAnim.setValue(SCREEN_HEIGHT); }
    }, [isVisible]);

    // ── Video reel status poll — mirrors Step6Media's Mux polling pattern ──
    useEffect(() => {
        const processing = videoReels.filter(r => r.status === 'processing' && r.uploadId);
        if (processing.length === 0) return;
        const t = setInterval(async () => {
            for (const r of processing) {
                try {
                    const res = await mediaService.getAssetStatus(r.uploadId!);
                    const s = res.data.status;
                    if (s === 'ready' || s === 'errored') {
                        setVideoReels(prev => prev.map(x => {
                            if (x.uploadId !== r.uploadId) return x;
                            return {
                                ...x,
                                status: s === 'ready' ? 'ready' as const : 'errored' as const,
                                muxPlaybackId: (res.data as any).playbackId || x.muxPlaybackId,
                                thumbnailUrl: (res.data as any).playbackId ? `https://image.mux.com/${(res.data as any).playbackId}/thumbnail.jpg?time=1` : x.thumbnailUrl,
                                duration: (res.data as any).duration ?? x.duration,
                                aspectRatio: (res.data as any).aspectRatio ?? x.aspectRatio,
                            };
                        }));
                    }
                } catch { /* keep polling */ }
            }
        }, 4000);
        return () => clearInterval(t);
    }, [videoReels]);

    const handleClose = () => {
        if (discardPromptVisible) {
            setDiscardPromptVisible(false);
            return;
        }
        if (dirtyTabs.size > 0) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            setDiscardPromptVisible(true);
            return;
        }
        Animated.timing(slideAnim, { toValue: SCREEN_HEIGHT, duration: 200, useNativeDriver: true })
            .start(() => closeSheet());
    };

    const handleConfirmDiscard = () => {
        setDiscardPromptVisible(false);
        setDirtyTabs(new Set());
        Animated.timing(slideAnim, { toValue: SCREEN_HEIGHT, duration: 200, useNativeDriver: true })
            .start(() => closeSheet());
    };

    const handleKeepEditing = () => setDiscardPromptVisible(false);

    // ── Save logic — single Save fans out to two endpoints in parallel ──
    const handleSaveAll = async () => {
        if (!user) return;
        if (dirtyTabs.has('experience')) {
            const missingDateIndex = experience.findIndex(exp => !exp.date?.trim());
            if (missingDateIndex !== -1) {
                Alert.alert('Missing Date', `Please enter a Date for Entry ${missingDateIndex + 1}.`);
                return;
            }
        }

        setIsSaving(true);

        // Compose payloads from dirty tabs
        const artistPayload: any = {};
        const organizerPayload: any = {};

        if (dirtyTabs.has('header')) {
            Object.assign(artistPayload, { displayName, headline, artistType, location, availability });
        }
        if (dirtyTabs.has('about')) {
            Object.assign(artistPayload, { bio, age, height, skinTone, skinToneHex });
        }
        if (dirtyTabs.has('identity')) {
            Object.assign(artistPayload, { skills, languages });
        }
        if (dirtyTabs.has('experience')) {
            Object.assign(artistPayload, { experience });
        }
        if (dirtyTabs.has('media')) {
            Object.assign(artistPayload, {
                profileImageUrl,
                galleryUrls: galleryUrls.filter(Boolean),
                videoReels: videoReels.filter(r => r.status !== 'processing' && r.status !== 'errored'),
                hasPhotos: galleryUrls.some(Boolean) || !!profileImageUrl,
            });
        }
        if (dirtyTabs.has('socials')) {
            Object.assign(artistPayload, { ...socials });
        }
        if (dirtyTabs.has('organization')) {
            Object.assign(organizerPayload, {
                organizationName: orgName,
                organizerTypeCategory: orgType,
                organizationWebsite: orgWebsite,
            });
        }
        if (dirtyTabs.has('billing')) {
            Object.assign(organizerPayload, {
                billingDetails: { legalBusinessName, gstNumber, billingAddress, state: billingState, pincode, country },
            });
        }

        try {
            // Track index of each task so we can match results back to which endpoint
            // they came from. Order: [artist?, organizer?] — depending on which has work.
            const tasks: Array<Promise<any>> = [];
            let artistTaskIndex = -1;
            let organizerTaskIndex = -1;
            if (Object.keys(artistPayload).length > 0) {
                artistTaskIndex = tasks.length;
                tasks.push(authService.updateProfile(artistPayload));
            }
            if (Object.keys(organizerPayload).length > 0) {
                organizerTaskIndex = tasks.length;
                tasks.push(authService.updateOrganizer(organizerPayload));
            }

            const results = await Promise.allSettled(tasks);
            // Identify which task(s) rejected by index — we know exactly which endpoint
            // each was. Group dirty tabs into artist-side and organizer-side, label the
            // failed group(s).
            const ARTIST_TAB_KEYS: TabKey[] = ['header', 'about', 'identity', 'experience', 'media', 'socials'];
            const ORGANIZER_TAB_KEYS: TabKey[] = ['organization', 'billing'];
            const failedKeys: TabKey[] = [];
            if (artistTaskIndex !== -1 && results[artistTaskIndex]?.status === 'rejected') {
                failedKeys.push(...ARTIST_TAB_KEYS.filter(k => dirtyTabs.has(k)));
            }
            if (organizerTaskIndex !== -1 && results[organizerTaskIndex]?.status === 'rejected') {
                failedKeys.push(...ORGANIZER_TAB_KEYS.filter(k => dirtyTabs.has(k)));
            }
            if (failedKeys.length > 0) {
                const failedTabNames = visibleTabs
                    .filter(t => failedKeys.includes(t.key))
                    .map(t => t.label)
                    .join(', ');
                setToast({ visible: true, variant: 'error', message: `Couldn't save ${failedTabNames}` });
                return;
            }

            // Merge successful results into authStore. Artist result spreads at the
            // top level (matches how /auth/me responses have always been merged).
            // Organizer result lands under user.organizerDetails — preserves the
            // shape that downstream consumers (mapUserToProfileData, ProfileScreen)
            // already read from. Spreading the Organizer doc at the top level
            // would clobber user._id with the organizer doc's own _id.
            const merged: any = { ...user };
            if (artistTaskIndex !== -1 && results[artistTaskIndex].status === 'fulfilled') {
                Object.assign(merged, (results[artistTaskIndex] as PromiseFulfilledResult<any>).value);
            }
            if (organizerTaskIndex !== -1 && results[organizerTaskIndex].status === 'fulfilled') {
                merged.organizerDetails = (results[organizerTaskIndex] as PromiseFulfilledResult<any>).value;
            }
            setAuth({ user: merged, accessToken: accessToken || '' });

            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setToast({ visible: true, variant: 'success', message: 'Profile updated' });
            setJustSaved(true);
            setDirtyTabs(new Set());
            setTimeout(() => setJustSaved(false), 2000);
        } catch (err) {
            console.error('[ProfileEditModal] Save failed:', err);
            setToast({ visible: true, variant: 'error', message: 'Could not save changes' });
        } finally {
            setIsSaving(false);
        }
    };

    const isFieldMissing = (keyword: string) => highlightMissing.some(m => m.toLowerCase().includes(keyword.toLowerCase()));
    const toggleSkill = (skill: string) => { setSkills(prev => (prev.includes(skill) ? prev.filter(s => s !== skill) : [...prev, skill])); setShowSkillDropdown(false); markDirty('identity'); };

    // ══════════════════════════════════
    //  SECTION RENDERERS (Variant H — each visually distinct)
    // ══════════════════════════════════

    // ── TAB 0: VERIFY — email add → 6-digit code → verified ──
    // Phone rung is read-only (no CTA — OTP already verified it at signup).
    // Email is a strengthener only; success copy stays plain, no "KYC"/"Level".
    const renderVerify = () => {
        const phone = (user as any)?.phoneNumber || '';
        const onSend = async () => {
            if (verifyBusy) return; setVerifyBusy(true);
            try { await authService.sendEmailCode(verifyEmail.trim().toLowerCase()); setVerifyStage('code'); }
            catch (e: any) { Alert.alert('Could not send code', e?.response?.data?.meta?.message || 'Try again.'); }
            finally { setVerifyBusy(false); }
        };
        const onVerify = async () => {
            if (verifyBusy) return; setVerifyBusy(true);
            try {
                const updated = await authService.verifyEmailCode(verifyEmail.trim().toLowerCase(), verifyCode.trim());
                setAuth({ user: { ...(user as any), ...updated }, accessToken: accessToken || '' });
                setVerifyStage('idle'); setVerifyCode('');
            } catch (e: any) { Alert.alert('Verification failed', e?.response?.data?.meta?.message || 'Check the code and try again.'); }
            finally { setVerifyBusy(false); }
        };
        return (
            <>
                {/* Ladder card */}
                <View style={{ backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: P.border, borderRadius: 16, padding: 16, marginBottom: 22 }}>
                    {/* Rung 1 — phone, read-only */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: emailVerified ? 14 : 16 }}>
                        <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: P.green, alignItems: 'center', justifyContent: 'center' }}><Check size={14} color={P.green} /></View>
                        <View style={{ flex: 1 }}><Text style={{ fontFamily: 'Outfit-SemiBold', fontSize: 15, color: P.textPrimary }}>Phone secured</Text><Text style={{ fontFamily: 'Outfit-Regular', fontSize: 12, color: P.textMuted }}>{phone}</Text></View>
                        <Text style={{ fontFamily: 'SpaceMono-Bold', fontSize: 10, color: P.green, letterSpacing: 1 }}>SECURED</Text>
                    </View>
                    {/* Rung 2 — email */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: emailVerified ? P.green : P.orange, borderStyle: emailVerified ? 'solid' : 'dashed', alignItems: 'center', justifyContent: 'center' }}>{emailVerified ? <Check size={14} color={P.green} /> : null}</View>
                        <View style={{ flex: 1 }}><Text style={{ fontFamily: 'Outfit-SemiBold', fontSize: 15, color: P.textPrimary }}>{emailVerified ? 'Email secured' : 'Add a backup email'}</Text><Text style={{ fontFamily: 'Outfit-Regular', fontSize: 12, color: P.textMuted }}>{emailVerified ? (user as any)?.email : 'So you never lose access to your account'}</Text></View>
                        {emailVerified ? <Text style={{ fontFamily: 'SpaceMono-Bold', fontSize: 10, color: P.green, letterSpacing: 1 }}>SECURED</Text> : null}
                    </View>
                </View>

                {!emailVerified && verifyStage === 'idle' && (
                    <>
                        <Field label="Backup email"><Input value={verifyEmail} onChangeText={setVerifyEmail} placeholder="name@email.com" keyboardType="email-address" autoCapitalize="none" /></Field>
                        <Pressable onPress={onSend} disabled={verifyBusy} style={{ opacity: verifyBusy ? 0.6 : 1 }}>
                            <View style={{ paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: P.accent }}>
                                {verifyBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: '#fff', fontFamily: 'Outfit-Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 }}>Send code</Text>}
                            </View>
                        </Pressable>
                        <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 11, color: P.textMuted, fontStyle: 'italic', marginTop: 10 }}>Used only for receipts, alerts, and account recovery. Never shown publicly.</Text>
                    </>
                )}

                {!emailVerified && verifyStage === 'code' && (
                    <>
                        <Field label="Enter the code">
                            <Input value={verifyCode} onChangeText={setVerifyCode} placeholder="6-digit code" keyboardType="number-pad" />
                        </Field>
                        <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 12, color: P.textSecondary, marginBottom: 14 }}>Sent to {verifyEmail} · <Text style={{ color: P.orange }} onPress={() => setVerifyStage('idle')}>Change</Text></Text>
                        <Pressable onPress={onVerify} disabled={verifyBusy} style={{ opacity: verifyBusy ? 0.6 : 1 }}>
                            <View style={{ paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: P.accent }}>
                                {verifyBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: '#fff', fontFamily: 'Outfit-Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 }}>Verify</Text>}
                            </View>
                        </Pressable>
                    </>
                )}

                {emailVerified && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <ShieldCheck size={15} color={P.green} /><Text style={{ fontFamily: 'Outfit-Medium', fontSize: 13, color: P.green }}>Your account is protected.</Text>
                    </View>
                )}
            </>
        );
    };

    // ── TAB 1: BASIC — Profile Card Preview ──
    // Media upload — hoisted to component scope so both the Basic photo and the
    // Media tab's gallery can trigger it.
    const performUpload = async (type: 'profile' | 'gallery', asset: ImagePicker.ImagePickerAsset, index?: number) => {
        const uploadKey = type === 'profile' ? 'profile' : `${type}-${index}`;
        setUploadingState((prev: any) => ({ ...prev, [uploadKey]: { progress: 0, uploading: true, localUri: asset.uri } }));
        const purpose = type === 'profile' ? 'avatar' as const : 'gallery' as const;
        const result = await uploadMediaFlow({ asset, entityType: 'user', entityId: user?._id || '', purpose, onProgress: (progress) => setUploadingState((prev: any) => ({ ...prev, [uploadKey]: { ...prev[uploadKey], progress, uploading: true } })) });
        setUploadingState((prev: any) => ({ ...prev, [uploadKey]: { ...prev[uploadKey], progress: 100, uploading: false } }));
        if (result.success && result.url) { if (type === 'profile') setProfileImageUrl(result.url!); else if (type === 'gallery' && index !== undefined) setGalleryUrls(prev => { const n = [...prev]; n[index] = result.url!; return n; }); markDirty('media'); }
        else Alert.alert('Upload Failed', result.error || 'Unknown error');
    };
    const handlePickMedia = async (type: 'profile' | 'gallery', index?: number) => {
        let asset: ImagePicker.ImagePickerAsset;
        if (type === 'profile') {
            // Avatar is a crop surface — pick full-res + in-app crop to the 1:1 frame.
            const cropped = await pickAndCrop('avatar');
            if (!cropped) return;
            asset = cropped;
        } else {
            // Gallery is NOT a crop surface — keep the OS picker.
            const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: false, aspect: [16, 9], quality: 0.8 });
            if (result.canceled) return;
            asset = result.assets[0];
        }
        const validation = validateMediaFile(asset, false);
        if (!validation.valid) { Alert.alert('Error', validation.error); return; }
        if (isLargeFile(asset)) { if (await confirm({ title: 'Large File', body: 'Continue?', confirmLabel: 'Continue' })) { performUpload(type, asset, index); } return; }
        performUpload(type, asset, index);
    };
    const profileState = uploadingState['profile'];

    // Dashed profile-photo avatar — matches the sign-up "Show your art" screen.
    // Shared by Basic and Media (both drive profileImageUrl via handlePickMedia).
    const renderAvatar = () => (
        <View style={{ alignItems: 'center', marginBottom: 20 }}>
            <View style={{ position: 'relative' }}>
                <TouchableOpacity
                    onPress={() => handlePickMedia('profile')}
                    disabled={profileState?.uploading}
                    style={{ width: 94, height: 94, borderRadius: 47, borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.22)', backgroundColor: P.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {profileImageUrl ? (
                        <Image source={{ uri: profileImageUrl }} style={{ width: '100%', height: '100%' }} />
                    ) : profileState?.uploading ? (
                        <><ActivityIndicator size="small" color={P.accent} /><Text style={{ color: P.textPrimary, fontFamily: 'Outfit-Bold', fontSize: 10, marginTop: 4 }}>{profileState?.progress || 0}%</Text></>
                    ) : (
                        <><Plus size={20} color={P.textMuted} /><Text style={{ color: P.textMuted, fontFamily: 'Outfit-Regular', fontSize: 8.5, marginTop: 3, maxWidth: 66, textAlign: 'center', lineHeight: 11 }}>Tap to add profile photo</Text></>
                    )}
                </TouchableOpacity>
                {!profileImageUrl && !profileState?.uploading && (
                    <View style={{ position: 'absolute', top: -5, right: -8, backgroundColor: P.surface, borderWidth: 1, borderColor: P.border, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 }}>
                        <Text style={{ fontFamily: 'SpaceMono-Regular', fontSize: 7, letterSpacing: 1, color: P.textSecondary }}>OPTIONAL</Text>
                    </View>
                )}
            </View>
            {profileImageUrl ? <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 12, color: P.orange, marginTop: 9 }}>Change photo</Text> : null}
        </View>
    );

    // Location is stored as a single "City, State" string; the editor splits it
    // into two dropdowns and recombines on change.
    const pickArtist = (t: string) => { setArtistType(t); markDirty('header'); setShowArtistPicker(false); };
    const pickState = (s: string) => { setLocState(s); setLocCity(''); setLocation(s); markDirty('header'); setShowStatePicker(false); };
    const pickCity = (c: string) => { setLocCity(c); setLocation([c, locState].filter(Boolean).join(', ')); markDirty('header'); setShowCityPicker(false); };

    const renderHeader = () => {
        const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); markDirty('header'); };
        return (
            <>
                {/* Profile photo — dashed avatar (register "Show your art" style) */}
                {renderAvatar()}
                <Field label="Display Name" highlighted={isFieldMissing('display name')} accent={P.orange}>
                    <Input value={displayName} onChangeText={set(setDisplayName)} placeholder="Your name" />
                </Field>
                <Field label="Headline"><Input value={headline} onChangeText={set(setHeadline)} placeholder="Singer | Performer | 5+ years" /></Field>
                <Field label="Artist Type" highlighted={isFieldMissing('artist type')} accent={P.orange}>
                    <DropdownButton value={artistType} placeholder="Select your craft" onPress={() => setShowArtistPicker(true)} />
                </Field>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Field label="State" style={{ flex: 1 }} highlighted={isFieldMissing('location')} accent={P.orange}>
                        <DropdownButton value={locState} placeholder="State" onPress={() => setShowStatePicker(true)} />
                    </Field>
                    <Field label="City" style={{ flex: 1 }}>
                        <DropdownButton value={locCity} placeholder="City" onPress={() => (locState ? setShowCityPicker(true) : setShowStatePicker(true))} />
                    </Field>
                </View>
                <Field label="Availability" accent={P.orange}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                        {([
                            { value: 'available', label: 'Available', color: P.green },
                            { value: 'tentative', label: 'Tentative', color: '#EAB308' },
                            { value: 'busy', label: 'Busy', color: P.danger },
                        ] as const).map(opt => {
                            const isSelected = availability === opt.value;
                            return (
                                <TouchableOpacity
                                    key={opt.value}
                                    onPress={() => {
                                        setAvailability(isSelected ? '' : opt.value);
                                        markDirty('header');
                                    }}
                                    style={{
                                        flex: 1,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 6,
                                        paddingVertical: 12,
                                        borderRadius: 12,
                                        borderWidth: 1.5,
                                        borderColor: isSelected ? opt.color : P.border,
                                        backgroundColor: isSelected ? `${opt.color}10` : 'rgba(255,255,255,0.02)',
                                    }}>
                                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: opt.color }} />
                                    <Text style={{
                                        fontFamily: isSelected ? 'Outfit-Bold' : 'Outfit-Medium',
                                        fontSize: 12,
                                        color: isSelected ? opt.color : P.textSecondary,
                                    }}>
                                        {opt.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </Field>
            </>
        );
    };

    // ── TAB 2: ABOUT — Editorial Canvas ──
    const handleBioRephrase = async () => {
        if (bioRephrasing || !bio.trim()) return;
        setBioRephrasing(true);
        try {
            const result = await gigService.rephraseText(bio);
            if (result?.rephrased) { setBio(result.rephrased); markDirty('about'); }
        } catch (e) { console.error('[ProfileEditModal] Bio rephrase failed:', e); }
        finally { setBioRephrasing(false); }
    };
    const renderAbout = () => {
        const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); markDirty('about'); };
        return (
            <>
                {/* Bio — plain field (matches the all-tabs mockup); rich text (RichTextInput) + AI rephrase */}
                <View style={{ marginBottom: 24 }}>
                    {isFieldMissing('bio') && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: P.orange }} /><Text style={{ color: P.orange, fontSize: 10, fontFamily: 'Outfit-Bold', textTransform: 'uppercase', letterSpacing: 1.5 }}>Required</Text></View>}
                    <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 11, color: P.textSecondary, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 8 }}>About you</Text>
                    <RichTextInput value={bio} onChangeText={set(setBio)} placeholder="Tell your story..." minHeight={120} />
                    <Pressable onPress={handleBioRephrase} disabled={bioRephrasing || !bio.trim()} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', marginTop: 10, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(139,92,246,0.4)', backgroundColor: 'rgba(139,92,246,0.08)', opacity: (bioRephrasing || !bio.trim()) ? 0.5 : 1 }}>
                        {bioRephrasing ? <ActivityIndicator size="small" color="#CDBBF5" /> : <Sparkles size={14} color="#A78BFA" />}
                        <Text style={{ fontFamily: 'Outfit-SemiBold', fontSize: 12, color: '#CDBBF5' }}>Rephrase with AI</Text>
                    </Pressable>
                </View>
                {/* Physical specs — age stepper · height dropdown · skin tone */}
                <View style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderWidth: 1, borderColor: P.border, borderRadius: 16, padding: 14, marginBottom: 20 }}>
                    <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.textSecondary, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 12 }}>Physical Specs</Text>
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                        <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 9, color: P.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 7 }}>Age</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: `${P.surface}cc`, borderWidth: 1, borderColor: P.border, borderRadius: 12, overflow: 'hidden' }}>
                                <TouchableOpacity onPress={() => { const n = Math.max(0, (parseInt(age, 10) || 0) - 1); set(setAge)(n ? String(n) : ''); }} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Minus size={16} color={P.textSecondary} /></TouchableOpacity>
                                <TextInput value={age} onChangeText={set(setAge)} placeholder="--" placeholderTextColor={P.textMuted} keyboardType="number-pad" style={{ flex: 1, textAlign: 'center', fontFamily: 'Outfit-Bold', fontSize: 16, color: P.textPrimary, padding: 0 }} />
                                <TouchableOpacity onPress={() => { const n = Math.min(99, (parseInt(age, 10) || 0) + 1); set(setAge)(String(n)); }} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Plus size={16} color={P.textSecondary} /></TouchableOpacity>
                            </View>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 9, color: P.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 7 }}>Height</Text>
                            <TouchableOpacity onPress={() => setShowHeightDropdown(true)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44, backgroundColor: `${P.surface}cc`, borderWidth: 1, borderColor: P.border, borderRadius: 12, paddingHorizontal: 12 }}>
                                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 15, color: height ? P.textPrimary : P.textMuted }}>{height || '--'}</Text>
                                <ChevronDown size={15} color={P.textSecondary} />
                            </TouchableOpacity>
                        </View>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 9 }}>
                        <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 9, color: P.textMuted, textTransform: 'uppercase', letterSpacing: 1 }}>Skin Tone</Text>
                        {skinTone ? <Text style={{ fontFamily: 'Outfit-SemiBold', fontSize: 11, color: P.textSecondary }}>{skinTone}</Text> : null}
                    </View>
                    <View style={{ flexDirection: 'row', gap: 9 }}>
                        {SKIN_TONES.map(t => (
                            <TouchableOpacity key={t.label} onPress={() => { setSkinTone(t.label); setSkinToneHex(t.hex); markDirty('about'); }}
                                style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: t.hex, borderWidth: 2, borderColor: skinTone === t.label ? P.orange : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                                {skinTone === t.label && <Check size={14} color={t.hex === '#fcd9b8' || t.hex === '#f0cbb0' ? '#000' : '#fff'} />}
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            </>
        );
    };

    // ── TAB 3: SKILLS — Tag Cloud Manager ──
    const renderIdentity = () => (
        <>
            <TouchableOpacity
                onPress={() => setShowSkillDropdown(true)}
                style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: `${P.orange}08`, borderWidth: 1.5, borderColor: `${P.orange}30`, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 16 }}>
                <Search size={16} color={P.orange} />
                <Text style={{ flex: 1, marginLeft: 10, color: P.textMuted, fontFamily: 'Outfit-Regular', fontSize: 14 }}>
                    Search or add skill…
                </Text>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {skills.map((skill, i) => (
                    <TouchableOpacity key={i} onPress={() => { setSkills(prev => prev.filter(s => s !== skill)); markDirty('identity'); }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: `${P.orange}12`, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 100, borderWidth: 1, borderColor: `${P.orange}30`, transform: [{ rotate: `${(i % 3 - 1) * 0.8}deg` }] }}>
                        <Text style={{ color: P.orange, fontFamily: 'Outfit-Medium', fontSize: 13 }}>{skill}</Text>
                        <X size={12} color={P.orange} />
                    </TouchableOpacity>
                ))}
            </View>
            <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.orange, textTransform: 'uppercase', letterSpacing: 1.5, textAlign: 'right', marginTop: 12 }}>
                {skills.length} skill{skills.length !== 1 ? 's' : ''} selected
            </Text>

            {/* ── Languages — bounded set, inline toggle pills ── */}
            <View style={{ marginTop: 24, borderTopWidth: 1, borderTopColor: P.border, paddingTop: 18 }}>
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.textMuted, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 12 }}>
                    Languages you perform in
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {LANGUAGE_OPTIONS.map((lang) => {
                        const on = languages.includes(lang);
                        return (
                            <TouchableOpacity
                                key={lang}
                                onPress={() => { setLanguages(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang]); markDirty('identity'); }}
                                style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 100, borderWidth: 1, backgroundColor: on ? `${P.orange}12` : 'transparent', borderColor: on ? `${P.orange}30` : P.border }}>
                                <Text style={{ color: on ? P.orange : P.textMuted, fontFamily: on ? 'Outfit-Medium' : 'Outfit-Regular', fontSize: 13 }}>{lang}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
        </>
    );

    // ── TAB 4: EXPERIENCE — Timeline Editor ──
    const renderExperience = () => {
        const handleAdd = () => { setExperience([...experience, { role: '', projectName: '', organization: '', location: '', description: '', date: '' }]); setExpandedEntries(prev => new Set(prev).add(experience.length)); markDirty('experience'); };
        const handleRemove = (index: number) => { const n = [...experience]; n.splice(index, 1); setExperience(n); markDirty('experience'); };
        const handleChange = (index: number, field: keyof ExperienceEntry, value: string) => { const n = [...experience]; n[index] = { ...n[index], [field]: value }; setExperience(n); markDirty('experience'); };
        const toggleExpand = (index: number) => { setExpandedEntries(prev => { const n = new Set(prev); n.has(index) ? n.delete(index) : n.add(index); return n; }); };

        return (
            <>
                <View style={{ position: 'relative', paddingLeft: 28 }}>
                    {/* Timeline line */}
                    {experience.length > 0 && <View style={{ position: 'absolute', left: 8, top: 6, bottom: 60, width: 2, backgroundColor: `${P.orange}30`, borderRadius: 1 }} />}
                    {experience.map((exp, index) => {
                        const isExpanded = expandedEntries.has(index);
                        return (
                            <View key={index} style={{ position: 'relative', paddingBottom: 20 }}>
                                {/* Timeline dot */}
                                <View style={{ position: 'absolute', left: -24, top: 6, width: index === 0 ? 12 : 10, height: index === 0 ? 12 : 10, borderRadius: index === 0 ? 6 : 5, backgroundColor: P.orange, borderWidth: 2, borderColor: P.bg, ...(index === 0 ? { shadowColor: P.orange, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.3, shadowRadius: 8 } : {}) }} />
                                {/* Entry card */}
                                <View style={{ backgroundColor: `${P.orange}04`, borderWidth: 1, borderColor: `${P.orange}15`, borderRadius: 14, padding: 14 }}>
                                    <Pressable onPress={() => toggleExpand(index)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontFamily: 'Outfit-SemiBold', fontSize: 14, color: P.textPrimary }}>{exp.role || exp.title || exp.projectName || 'New Entry'}</Text>
                                            {exp.date && <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 11, color: P.orange, marginTop: 2 }}>{exp.date}</Text>}
                                        </View>
                                        <View style={{ flexDirection: 'row', gap: 8 }}>
                                            <TouchableOpacity onPress={() => handleRemove(index)} hitSlop={12}><Trash2 size={14} color={P.danger} /></TouchableOpacity>
                                            {isExpanded ? <ChevronUp size={16} color={P.orange} /> : <ChevronDown size={16} color={P.textMuted} />}
                                        </View>
                                    </Pressable>
                                    {isExpanded && (
                                        <View style={{ gap: 10, marginTop: 14, borderTopWidth: 1, borderTopColor: `${P.orange}10`, paddingTop: 14 }}>
                                            <MiniField label="Role / Title"><Input placeholder="Lead Singer" value={exp.role ?? exp.title ?? ''} onChangeText={(v) => handleChange(index, 'role', v)} /></MiniField>
                                            <MiniField label="Production / Project"><Input placeholder="Summer Fest 2024" value={exp.projectName ?? exp.title ?? ''} onChangeText={(v) => handleChange(index, 'projectName', v)} /></MiniField>
                                            <MiniField label="Organization"><Input placeholder="Moonlight Studios" value={exp.organization || ''} onChangeText={(v) => handleChange(index, 'organization', v)} /></MiniField>
                                            <MiniField label="Location"><Input placeholder="Main Stadium" value={exp.location ?? exp.venue ?? ''} onChangeText={(v) => handleChange(index, 'location', v)} /></MiniField>
                                            <AITextInput label="Description" placeholder="Describe your role..." value={exp.description || ''} onChangeText={(val: string) => handleChange(index, 'description', val)} />
                                            <MiniField label="Date"><Input placeholder="MM - YYYY or range" value={exp.date || ''} onChangeText={(v) => handleChange(index, 'date', v)} /></MiniField>
                                        </View>
                                    )}
                                </View>
                            </View>
                        );
                    })}
                </View>
                <TouchableOpacity onPress={handleAdd} style={{ height: 48, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: `${P.orange}50`, backgroundColor: `${P.orange}06`, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
                    <Plus size={16} color={P.orange} /><Text style={{ color: P.orange, fontFamily: 'Outfit-Bold', fontSize: 13 }}>Add Experience</Text>
                </TouchableOpacity>
            </>
        );
    };

    // ── TAB 5: MEDIA — Bento Upload Grid ──
    const renderMedia = () => {
        const removeMedia = (index: number) => { setGalleryUrls(prev => { const n = [...prev]; n[index] = ''; return n; }); markDirty('media'); };

        // ── Video reel pick → Mux direct upload (never S3) ──
        const handlePickVideo = async () => {
            // 60s cap mirrors Step6Media's event-video picker (spec: max 3 reels, 60s each).
            const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Videos, quality: 0.8, videoMaxDuration: 60 });
            if (result.canceled) return;
            const asset = result.assets[0];
            const validation = validateMediaFile(asset, true);
            if (!validation.valid) { Alert.alert('Error', validation.error); return; }
            if (isLargeFile(asset)) { if (await confirm({ title: 'Large File', body: 'Continue?', confirmLabel: 'Continue' })) { performVideoUpload(asset); } return; }
            performVideoUpload(asset);
        };
        const performVideoUpload = async (asset: ImagePicker.ImagePickerAsset) => {
            const result = await uploadVideoFlow({ asset, entityType: 'user', entityId: user?._id || '', purpose: 'portfolio' });
            if (result.success && result.uploadId) {
                setVideoReels(prev => ([...prev, { muxPlaybackId: '', status: 'processing' as const, uploadId: result.uploadId }]).slice(0, 3));
                markDirty('media');
            } else {
                Alert.alert('Upload Failed', result.error || 'Unknown error');
            }
        };
        const removeReel = (index: number) => { setVideoReels(prev => prev.filter((_, i) => i !== index)); markDirty('media'); };

        const MediaSlot = ({ type, index, url }: { type: 'gallery'; index: number; url: string }) => {
            const uploadKey = `${type}-${index}`; const state = uploadingState[uploadKey]; const isUploading = state?.uploading;
            return (
                <View style={{ flex: 1, aspectRatio: 1, backgroundColor: `${P.orange}06`, borderWidth: 1, borderColor: `${P.orange}15`, borderRadius: 16, overflow: 'hidden' }}>
                    {url ? (<Pressable style={{ flex: 1 }} onPress={() => setViewer({ type: 'photo', url })}><Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} /><TouchableOpacity onPress={() => removeMedia(index)} style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={12} color={P.danger} /></TouchableOpacity></Pressable>)
                    : isUploading ? (<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="small" color={P.orange} /><Text style={{ color: P.textPrimary, fontFamily: 'Outfit-Bold', fontSize: 10, marginTop: 4 }}>{state?.progress || 0}%</Text></View>)
                    : (<TouchableOpacity onPress={() => handlePickMedia(type, index)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' }}><Plus size={20} color={P.orange} /><Text style={{ color: P.orange, fontFamily: 'Outfit-Bold', fontSize: 9, marginTop: 4, textTransform: 'uppercase', letterSpacing: 1 }}>Photo</Text></TouchableOpacity>)}
                </View>
            );
        };

        // Reel slot: mirrors Step6Media's video branch — processing tile, Mux
        // poster thumbnail when ready, empty "Add reel" affordance otherwise.
        // Full inline playback is a later task; this edit slot only needs the
        // processing/poster states.
        const ReelSlot = ({ reel }: { reel?: ProfileVideoReel }) => (
            <View style={{ flex: 1, aspectRatio: 16 / 9, backgroundColor: `${P.orange}06`, borderWidth: 1, borderColor: `${P.orange}15`, borderRadius: 16, overflow: 'hidden' }}>
                {reel && reel.status === 'processing' ? (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                        <ActivityIndicator size="small" color={P.orange} />
                        <Text style={{ color: P.textSecondary, fontFamily: 'Outfit-Bold', fontSize: 10, marginTop: 6, textTransform: 'uppercase', letterSpacing: 1 }}>Processing…</Text>
                    </View>
                ) : reel && reel.status === 'errored' ? (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: P.danger, fontFamily: 'Outfit-Bold', fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}>Failed — remove</Text>
                        <TouchableOpacity onPress={() => removeReel(videoReels.indexOf(reel))} style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={12} color={P.danger} /></TouchableOpacity>
                    </View>
                ) : reel ? (
                    <Pressable style={{ flex: 1 }} onPress={() => reel.muxPlaybackId && setViewer({ type: 'video', playbackId: reel.muxPlaybackId, poster: reel.thumbnailUrl })}>
                        {reel.thumbnailUrl ? <Image source={{ uri: reel.thumbnailUrl }} style={{ width: '100%', height: '100%' }} /> : null}
                        {/* play affordance — signals the reel is tappable to play */}
                        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}><Play size={18} color="#fff" fill="#fff" /></View>
                        </View>
                        <TouchableOpacity onPress={() => removeReel(videoReels.indexOf(reel))} style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={12} color={P.danger} /></TouchableOpacity>
                    </Pressable>
                ) : (
                    <TouchableOpacity onPress={handlePickVideo} accessibilityLabel="Add reel" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' }}>
                        <VideoIcon size={20} color={P.orange} />
                        <Text style={{ color: P.orange, fontFamily: 'Outfit-Bold', fontSize: 9, marginTop: 4, textTransform: 'uppercase', letterSpacing: 1 }}>Add reel</Text>
                    </TouchableOpacity>
                )}
            </View>
        );

        return (
            <>
                {/* Profile photo — same dashed avatar as Basic */}
                {renderAvatar()}
                {/* Gallery — 2+3 bento */}
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.textSecondary, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 10 }}>Gallery ({galleryUrls.filter(Boolean).length}/5)</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>{[0, 1].map(i => <MediaSlot key={i} type="gallery" index={i} url={galleryUrls[i] || ''} />)}</View>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 24 }}>{[2, 3, 4].map(i => <MediaSlot key={i} type="gallery" index={i} url={galleryUrls[i] || ''} />)}</View>
                {/* Videos — 16:9 cinematic, uploaded via Mux */}
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.textSecondary, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 10 }}>Reels ({videoReels.length}/3)</Text>
                <View style={{ gap: 8 }}>
                    {[0, 1, 2].map(i => <ReelSlot key={i} reel={videoReels[i]} />)}
                </View>
            </>
        );
    };

    // ── TAB 6: SOCIAL — Branded Rows ──
    const SOCIAL_PLATFORMS = [
        { key: 'instagramHandle', label: 'INSTAGRAM', icon: Instagram, color: '#E1306C', placeholder: 'username' },
        { key: 'youtubeUrl', label: 'YOUTUBE', icon: Youtube, color: '#FF0000', placeholder: 'youtube.com/...' },
        { key: 'spotifyUrl', label: 'SPOTIFY', icon: Music, color: '#1ED760', placeholder: 'open.spotify.com/...' },
        { key: 'soundcloudUrl', label: 'SOUNDCLOUD', icon: Headphones, color: '#FF8800', placeholder: 'soundcloud.com/...' },
    ];
    const renderSocials = () => (
        <>
            {SOCIAL_PLATFORMS.map((p, i) => {
                const Icon = p.icon;
                return (
                    <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: i < SOCIAL_PLATFORMS.length - 1 ? 1 : 0, borderBottomColor: P.border }}>
                        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: `${p.color}18`, alignItems: 'center', justifyContent: 'center' }}>
                            <Icon size={20} color={p.color} />
                        </View>
                        <View style={{ flex: 1, gap: 4 }}>
                            <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: p.color, textTransform: 'uppercase', letterSpacing: 1.5 }}>{p.label}</Text>
                            <TextInput value={(socials as any)[p.key]} onChangeText={t => { setSocials(s => ({ ...s, [p.key]: t })); markDirty('socials'); }} placeholder={p.placeholder} placeholderTextColor={P.textMuted}
                                style={{ backgroundColor: `${P.surface}cc`, borderWidth: 1, borderColor: P.border, borderLeftWidth: 2, borderLeftColor: `${p.color}40`, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: P.textPrimary, fontFamily: 'Outfit-Regular', fontSize: 14 }} autoCapitalize="none" />
                        </View>
                    </View>
                );
            })}
        </>
    );

    // ── TAB 7: ORGANIZATION — Business Card Selector ──
    // Canonical CL org types (single source of truth) with per-type icons.
    const ORG_TYPE_ICONS: Record<string, any> = {
        individual: UserIcon,
        production_company: Building2,
        performing_arts_group: Users,
        academy: Home,
    };
    const ORG_TYPES = CL_ORG_TYPES.map((t) => ({ label: t.label, value: t.value, icon: ORG_TYPE_ICONS[t.value] }));
    const renderOrganization = () => {
        const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); markDirty('organization'); };
        return (
            <>
                <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 11, color: P.textMuted, fontStyle: 'italic', marginBottom: 16 }}>
                    Optional — fill this in when you want to post gigs as an organization.
                </Text>
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.orange, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 12 }}>Type</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 }}>
                    {ORG_TYPES.map(type => {
                        const isSelected = orgType === type.value; const OrgIcon = type.icon;
                        return (
                            <TouchableOpacity key={type.value} onPress={() => { setOrgType(type.value); markDirty('organization'); }} style={{ width: (SCREEN_WIDTH - 40 - 20 - 10) / 2, minHeight: 72, backgroundColor: isSelected ? `${P.orange}08` : 'rgba(255,255,255,0.02)', borderRadius: 16, borderWidth: 1.5, borderColor: isSelected ? P.orange : P.border, padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                                <OrgIcon size={20} color={isSelected ? P.orange : P.textMuted} />
                                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 12, color: isSelected ? P.orange : P.textSecondary }}>{type.label}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
                <View style={{ height: 1, backgroundColor: P.border, marginBottom: 20 }} />
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 10, color: P.orange, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 12 }}>Details</Text>
                <Field label="Organization Name" highlighted={isFieldMissing('organization')} accent={P.orange}>
                    <Input value={orgName} onChangeText={set(setOrgName)} placeholder="Organization name" />
                </Field>
                <Field label="Website"><Input value={orgWebsite} onChangeText={set(setOrgWebsite)} placeholder="https://..." /></Field>
            </>
        );
    };

    // ── TAB 8: BILLING — Ruled Document ──
    const renderBilling = () => {
        const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); markDirty('billing'); };
        return (
            <>
                <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 11, color: P.orange, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 4 }}>Billing Details</Text>
                <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 11, color: P.textMuted, fontStyle: 'italic', marginBottom: 20 }}>Optional — only required if you'll invoice as a registered business.</Text>
                {/* Group 1: Business Identity */}
                <View style={{ borderLeftWidth: 2, borderLeftColor: `${P.orange}30`, paddingLeft: 16, backgroundColor: `${P.orange}02`, borderRadius: 14, borderTopLeftRadius: 0, borderBottomLeftRadius: 0, padding: 16, marginBottom: 20 }}>
                    <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 9, color: P.orange, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 14 }}>Business Identity</Text>
                    <View style={{ borderBottomWidth: 1, borderBottomColor: `${P.orange}10`, paddingBottom: 20, marginBottom: 20 }}>
                        <Field label="Legal Business Name"><Input value={legalBusinessName} onChangeText={set(setLegalBusinessName)} placeholder="Registered business name" /></Field>
                    </View>
                    <Field label="GST Number" style={{ marginBottom: 0 }}><Input value={gstNumber} onChangeText={set(setGstNumber)} placeholder="22AAAAA0000A1Z5" /></Field>
                </View>
                {/* Group 2: Address */}
                <View style={{ borderLeftWidth: 2, borderLeftColor: `${P.orange}30`, paddingLeft: 16, backgroundColor: `${P.orange}02`, borderRadius: 14, borderTopLeftRadius: 0, borderBottomLeftRadius: 0, padding: 16 }}>
                    <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 9, color: P.orange, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 14 }}>Address</Text>
                    <View style={{ borderBottomWidth: 1, borderBottomColor: `${P.orange}10`, paddingBottom: 20, marginBottom: 20 }}>
                        <Field label="Billing Address"><Input value={billingAddress} onChangeText={set(setBillingAddress)} placeholder="Street address" /></Field>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10, borderBottomWidth: 1, borderBottomColor: `${P.orange}10`, paddingBottom: 20, marginBottom: 20 }}>
                        <Field label="State" style={{ flex: 1, marginBottom: 0 }}><Input value={billingState} onChangeText={set(setBillingState)} placeholder="State" /></Field>
                        <Field label="Pincode" style={{ flex: 1, marginBottom: 0 }}><Input value={pincode} onChangeText={set(setPincode)} placeholder="560001" /></Field>
                    </View>
                    <Field label="Country" style={{ marginBottom: 0 }}><Input value={country} onChangeText={set(setCountry)} placeholder="India" /></Field>
                </View>
            </>
        );
    };

    // Ordered list of every section — all rendered, stacked, in one scroll.
    const SECTION_RENDERERS: { key: TabKey; render: () => React.ReactNode }[] = [
        { key: 'verify', render: renderVerify },
        { key: 'header', render: renderHeader },
        { key: 'about', render: renderAbout },
        { key: 'identity', render: renderIdentity },
        { key: 'experience', render: renderExperience },
        { key: 'media', render: renderMedia },
        { key: 'socials', render: renderSocials },
        { key: 'organization', render: renderOrganization },
        { key: 'billing', render: renderBilling },
    ];

    if (!isVisible) return null;

    const isSaved = justSaved;

    return (
        <Modal visible transparent animationType="none" onRequestClose={handleClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                <TouchableOpacity activeOpacity={1} onPress={handleClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' }}>
                    <Animated.View style={{ transform: [{ translateY: slideAnim }], flex: 1, marginTop: Platform.OS === 'ios' ? 56 : 36, backgroundColor: P.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: P.border, overflow: 'hidden' }}>
                        <TouchableOpacity activeOpacity={1} style={{ flex: 1 }}>

                            {/* Handle + Header */}
                            <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
                                <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)' }} />
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: P.border }}>
                                <Text style={{ fontFamily: 'DMSerifDisplay_400Regular', fontSize: 21, color: P.textPrimary }}>Edit Profile</Text>
                                <TouchableOpacity
                                    onPress={handleClose}
                                    accessibilityLabel="Close edit modal"
                                    style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' }}>
                                    <X size={16} color={P.textSecondary} />
                                </TouchableOpacity>
                            </View>

                            {/* Tab Bar — animated pill + dirty/complete dots */}
                            <EditModalTabBar
                                tabs={visibleTabs.map(t => ({
                                    key: t.key,
                                    label: t.label,
                                    icon: t.icon,
                                    optional: t.optional,
                                    isComplete: t.key === 'verify' ? emailVerified : t.checkComplete(profileData),
                                    isDirty: dirtyTabs.has(t.key),
                                }))}
                                active={activeTab}
                                onChange={goTo}
                            />

                            {/* Content — all sections stacked in one scroll; the tab bar scroll-spies */}
                            <ScrollView
                                ref={scrollRef}
                                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 150 }}
                                keyboardShouldPersistTaps="handled"
                                onScroll={onBodyScroll}
                                scrollEventThrottle={16}
                                showsVerticalScrollIndicator={false}>
                                {SECTION_RENDERERS.filter(s => visibleTabs.some(t => t.key === s.key)).map(({ key, render }, idx) => {
                                    const def = visibleTabs.find(t => t.key === key);
                                    if (!def) return null;
                                    const meta = SECTION_META[key];
                                    return (
                                        <View key={key} onLayout={onSectionLayout(key)} style={{ marginBottom: 30 }}>
                                            <View style={{ marginBottom: 16 }}>
                                                <Text style={{ fontFamily: 'SpaceMono-Regular', fontSize: 9, letterSpacing: 2.2, color: P.textMuted, marginBottom: 7 }}>
                                                    {String(idx + 1).padStart(2, '0')} · {meta?.eyebrow || def.label.toUpperCase()}{def.optional ? '  ·  OPTIONAL' : ''}
                                                </Text>
                                                <Text style={{ fontFamily: 'DMSerifDisplay_400Regular', fontSize: 23, color: P.textPrimary, letterSpacing: -0.3 }}>
                                                    {meta?.title || def.label}
                                                </Text>
                                                {meta?.sub ? <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 11.5, color: P.textMuted, marginTop: 6, lineHeight: 16 }}>{meta.sub}</Text> : null}
                                            </View>
                                            {render()}
                                        </View>
                                    );
                                })}
                            </ScrollView>

                            {/* Footer — neutral Save (no longer tied to the active section) */}
                            <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingVertical: 14, paddingBottom: Platform.OS === 'ios' ? 34 : 14, backgroundColor: P.bg, borderTopWidth: 1, borderTopColor: P.border, flexDirection: 'row', gap: 12 }}>
                                <TouchableOpacity onPress={handleClose} style={{ flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: P.border, alignItems: 'center' }}>
                                    <Text style={{ color: P.textSecondary, fontFamily: 'Outfit-Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 }}>Cancel</Text>
                                </TouchableOpacity>
                                <Pressable onPress={handleSaveAll} disabled={isSaving} style={({ pressed }) => ({ flex: 1, opacity: isSaving ? 0.6 : pressed ? 0.9 : 1 })}>
                                    <LinearGradient colors={isSaved ? [P.green, '#059669'] : [P.accent, P.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ paddingVertical: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                        {isSaving ? <ActivityIndicator size="small" color="#fff" /> : isSaved ? <Check size={16} color="#fff" /> : null}
                                        <Text style={{ color: '#fff', fontFamily: 'Outfit-Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 }}>
                                            {isSaving ? 'Saving…' : isSaved ? 'Saved!' : 'Save changes'}
                                        </Text>
                                    </LinearGradient>
                                </Pressable>
                            </View>

                            <EditModalToast state={toast} onDismiss={() => setToast(null)} />

                            {discardPromptVisible && (
                                <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
                                    {/* scrim — dims the form; tap outside the card = keep editing */}
                                    <Pressable
                                        onPress={handleKeepEditing}
                                        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}
                                    />
                                    {/* centered dialog — floats in the middle of the form */}
                                    <View style={{
                                        width: '100%', maxWidth: 360,
                                        backgroundColor: P.surfaceLight, borderWidth: 1, borderColor: P.border, borderRadius: 20,
                                        padding: 22, gap: 10,
                                        shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 28, shadowOffset: { width: 0, height: 14 }, elevation: 16,
                                    }}>
                                        <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 17, color: P.textPrimary }}>
                                            You have unsaved changes
                                        </Text>
                                        <Text style={{ fontFamily: 'Outfit-Regular', fontSize: 13, lineHeight: 19, color: P.textSecondary, marginBottom: 6 }}>
                                            Your edits haven’t been saved yet. Leave now and you’ll lose them.
                                        </Text>
                                        <View style={{ flexDirection: 'row', gap: 12 }}>
                                            <TouchableOpacity
                                                onPress={handleKeepEditing}
                                                style={{ flex: 1, paddingVertical: 13, borderRadius: 12, borderWidth: 1, borderColor: P.border, alignItems: 'center' }}>
                                                <Text numberOfLines={1} style={{ color: P.textSecondary, fontFamily: 'Outfit-Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 }}>
                                                    Keep editing
                                                </Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                onPress={handleConfirmDiscard}
                                                style={{ flex: 1, paddingVertical: 13, borderRadius: 12, backgroundColor: P.danger, alignItems: 'center' }}>
                                                <Text numberOfLines={1} style={{ color: '#fff', fontFamily: 'Outfit-Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 }}>
                                                    Discard
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </View>
                            )}

                            <HeightPickerSheet
                                visible={showHeightDropdown}
                                value={height}
                                onSelect={(v) => { setHeight(v); markDirty('about'); }}
                                onClose={() => setShowHeightDropdown(false)}
                            />

                            <SkillSearchSheet
                                visible={showSkillDropdown}
                                selected={skills}
                                onToggle={toggleSkill}
                                onClose={() => setShowSkillDropdown(false)}
                            />

                            <OptionPickerSheet
                                visible={showArtistPicker}
                                title="Artist type"
                                options={ARTIST_TYPES.map(a => a.label)}
                                value={artistType}
                                onSelect={pickArtist}
                                onClose={() => setShowArtistPicker(false)}
                                allowCustom
                            />
                            <OptionPickerSheet
                                visible={showStatePicker}
                                title="State"
                                options={[...INDIAN_STATES]}
                                value={locState}
                                onSelect={pickState}
                                onClose={() => setShowStatePicker(false)}
                            />
                            <OptionPickerSheet
                                visible={showCityPicker}
                                title="City"
                                options={citiesForState(locState)}
                                value={locCity}
                                onSelect={pickCity}
                                onClose={() => setShowCityPicker(false)}
                                allowCustom
                            />

                            <MediaCropper {...cropperProps} />

                            {/* Tap-to-view/play lightbox — view a photo or play a reel, nothing else */}
                            {viewer && (
                                <Modal visible transparent animationType="fade" onRequestClose={() => setViewer(null)}>
                                    <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' }}>
                                        <TouchableOpacity onPress={() => setViewer(null)} accessibilityLabel="Close viewer" style={{ position: 'absolute', top: Platform.OS === 'ios' ? 56 : 28, right: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}><X size={18} color="#fff" /></TouchableOpacity>
                                        {viewer.type === 'photo' ? (
                                            <Image source={{ uri: viewer.url }} style={{ width: '100%', height: '82%' }} resizeMode="contain" />
                                        ) : (
                                            <Pressable onPress={() => {}} style={{ width: '94%', height: '78%' }}>
                                                <React.Suspense fallback={<ActivityIndicator size="large" color="#fff" />}>
                                                    <LazyVideoPlayer playbackId={viewer.playbackId!} poster={viewer.poster || (viewer.playbackId ? `https://image.mux.com/${viewer.playbackId}/thumbnail.jpg?time=1` : undefined)} fill contentFit="contain" />
                                                </React.Suspense>
                                            </Pressable>
                                        )}
                                    </Pressable>
                                </Modal>
                            )}

                        </TouchableOpacity>
                    </Animated.View>
                </TouchableOpacity>
            </KeyboardAvoidingView>
        </Modal>
    );
};
