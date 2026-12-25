/**
 * Smoke test — CreativeLeadCompanyEdit mounts on a populated organizer and on a
 * cold-start (empty) one, surfacing the editorial section heads + save control.
 * All data/media hooks are mocked; we only assert the editor renders key text.
 */
import React from 'react';

let mockUser: any;
let mockRole: string;
let mockOrganizer: any;

jest.mock('@/stores/authStore', () => {
    const useAuthStore: any = (sel: any) => sel({ user: mockUser, role: mockRole });
    useAuthStore.setState = jest.fn();
    useAuthStore.getState = () => ({ user: mockUser, role: mockRole, accessToken: null });
    return { __esModule: true, useAuthStore, default: useAuthStore };
});
jest.mock('@/hooks/useOrganizer', () => ({ useOrganizer: () => ({ organizer: mockOrganizer }) }));
jest.mock('@/hooks/usePickAndCrop', () => ({
    __esModule: true,
    usePickAndCrop: () => ({ pickAndCrop: jest.fn(), cropperProps: {} }),
    default: () => ({ pickAndCrop: jest.fn(), cropperProps: {} }),
}));
jest.mock('@/components/media/MediaCropper', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/inputs/SearchableMultiSelect', () => ({ SearchableMultiSelect: () => null }));
jest.mock('@/utils/upload', () => ({ uploadMediaFlow: jest.fn(), validateMediaFile: () => ({ valid: true }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
let mockCanGoBack = true;
const mockBack = jest.fn();
const mockReplace = jest.fn();
// Lazy wrappers: ESM imports (which pull in expo-router) are hoisted above these
// const assignments, so the factory must resolve them at call time, not capture.
jest.mock('expo-router', () => ({
    router: {
        back: (...a: any[]) => mockBack(...a),
        push: jest.fn(),
        replace: (...a: any[]) => mockReplace(...a),
        canGoBack: () => mockCanGoBack,
    },
    useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn(), MediaTypeOptions: { Images: 'Images' } }));

const TestRenderer = require('react-test-renderer');
import { CreativeLeadCompanyEdit } from '../CreativeLeadCompanyEdit';

function collectText(node: any, out: string[] = []): string[] {
    if (node == null) return out;
    if (typeof node === 'string') { out.push(node); return out; }
    if (Array.isArray(node)) { node.forEach((n) => collectText(n, out)); return out; }
    if (node.children) collectText(node.children, out);
    return out;
}

function renderText(): string {
    let r: any;
    TestRenderer.act(() => {
        r = TestRenderer.create(<CreativeLeadCompanyEdit />);
    });
    const txt = collectText(r.toJSON()).join(' ');
    TestRenderer.act(() => { r.unmount(); });
    return txt;
}

describe('CreativeLeadCompanyEdit smoke', () => {
    it('renders a populated company', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1', coverImageUrl: 'https://img/cover.jpg', location: 'Pune', instagramHandle: '@mehfil.collective' };
        mockOrganizer = {
            organizationName: 'Mehfil Collective',
            organizerTypeCategory: 'production_company',
            logoUrl: 'https://img/logo.jpg',
            tagline: 'Weddings & corporate shows, done right.',
            bio: 'A Pune production house.',
            services: ['Sangeet', 'Bollywood'],
            photos: ['https://img/1.jpg', 'https://img/2.jpg'],
            organizationWebsite: 'mehfilcollective.in',
            yearsInBusiness: 6,
            teamSize: 8,
        };

        const txt = renderText();
        expect(txt).toContain('Edit company');
        expect(txt).toContain('The masthead');
        expect(txt).toContain('What you do');
        expect(txt).toContain('known for');       // Specialties title
        expect(txt).toContain('The showcase');     // Productions title
        expect(txt).toContain('Arts group'); // org-type option label
        expect(txt).toContain('Event company, production house, agency'); // examples for the chosen type
        expect(txt).toContain('Weddings & corporate shows, done right.'); // tagline loads (editable now)
        expect(txt).toContain('Spotify');            // Links: new Spotify field
        expect(txt).toContain('Coming soon');       // Team / Billing (P2)
        expect(txt).toContain('Save changes');
    });

    it('renders a cold-start company without crashing', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1' };
        mockOrganizer = undefined;

        const txt = renderText();
        expect(txt).toContain('Edit company');
        expect(txt).toContain('The masthead');
        expect(txt).toContain('Save changes');
    });

    // Close button must not dead-end when there's no history to pop (e.g. an idle
    // browser tab discarded + reloaded straight onto the editor).
    const renderEditor = () => {
        let r: any;
        TestRenderer.act(() => { r = TestRenderer.create(<CreativeLeadCompanyEdit />); });
        return r;
    };
    const pressClose = (r: any) => {
        const node = r.root
            .findAll((n: any) => n.props.testID === 'cl-edit-close')
            .find((n: any) => typeof n.props.onPress === 'function');
        TestRenderer.act(() => { node.props.onPress(); });
    };

    it('close falls back to the home route when there is no history to pop', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1' };
        mockOrganizer = { organizationName: 'Mehfil Collective' };
        mockBack.mockClear(); mockReplace.mockClear();
        mockCanGoBack = false;
        const r = renderEditor();
        pressClose(r);                                  // pristine form → closeEditor()
        expect(mockReplace).toHaveBeenCalledWith('/');
        expect(mockBack).not.toHaveBeenCalled();
        TestRenderer.act(() => { r.unmount(); });
    });

    it('close pops history when it can', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1' };
        mockOrganizer = { organizationName: 'Mehfil Collective' };
        mockBack.mockClear(); mockReplace.mockClear();
        mockCanGoBack = true;
        const r = renderEditor();
        pressClose(r);
        expect(mockBack).toHaveBeenCalled();
        expect(mockReplace).not.toHaveBeenCalled();
        TestRenderer.act(() => { r.unmount(); });
    });

    // A DIRTY form shows an in-app discard prompt (cross-platform — no Alert.alert,
    // which is unreliable on web). It gates the close.
    const has = (r: any, id: string) => r.root.findAll((n: any) => n.props.testID === id).length > 0;
    const press = (r: any, id: string) => {
        const node = r.root.findAll((n: any) => n.props.testID === id).find((n: any) => typeof n.props.onPress === 'function');
        TestRenderer.act(() => { node.props.onPress(); });
    };
    const makeDirty = (r: any) => {
        const field = r.root.findAll((n: any) => typeof n.props.onChangeText === 'function')[0];
        TestRenderer.act(() => { field.props.onChangeText('Mehfil Collective edited'); });
    };

    it('dirty close opens the in-app discard prompt, then Discard closes', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1' };
        mockOrganizer = { organizationName: 'Mehfil Collective' };
        mockBack.mockClear(); mockReplace.mockClear();
        mockCanGoBack = true;
        const r = renderEditor();
        makeDirty(r);
        pressClose(r);
        expect(has(r, 'cl-edit-discard')).toBe(true);   // prompt shown
        expect(mockBack).not.toHaveBeenCalled();         // not closed yet
        press(r, 'cl-edit-discard-confirm');
        expect(mockBack).toHaveBeenCalled();             // Discard → closed
        TestRenderer.act(() => { r.unmount(); });
    });

    it('dirty close → Keep editing dismisses the prompt and stays', () => {
        mockRole = 'creative_lead';
        mockUser = { _id: 'org1' };
        mockOrganizer = { organizationName: 'Mehfil Collective' };
        mockBack.mockClear(); mockReplace.mockClear();
        mockCanGoBack = true;
        const r = renderEditor();
        makeDirty(r);
        pressClose(r);
        expect(has(r, 'cl-edit-discard')).toBe(true);
        press(r, 'cl-edit-discard-keep');
        expect(has(r, 'cl-edit-discard')).toBe(false);  // dismissed
        expect(mockBack).not.toHaveBeenCalled();         // stayed on the form
        TestRenderer.act(() => { r.unmount(); });
    });
});
